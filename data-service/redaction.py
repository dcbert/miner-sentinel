"""Remove private data from miner replies and error text before they leave the server."""

import ipaddress
import json
import re

# Kept readable because the pool in use is the point of many bug reports
PUBLIC_POOL_DOMAINS = (
    'ckpool.org', 'public-pool.io', 'parasite.wtf', 'parasite.space',
    'btcpowlab-pool.com', 'ocean.xyz', 'braiins.com', 'slushpool.com',
    'nicehash.com', 'viabtc.com', 'f2pool.com', 'antpool.com',
)

# Default host names that are also make or model names
GENERIC_VALUES = {'bitaxe', 'avalon', 'avalon nano 3s', 'nmaxe', 'nerdnos', 'nerdqaxe', 'true', 'false', 'none', 'null'}

_WALLET = re.compile(
    r'(?<![A-Za-z0-9])'
    r'(?P<address>(?i:bc1|tb1|bcrt1)[0-9A-Za-z]{6,}|[123mn][1-9A-HJ-NP-Za-km-z]{25,34})'
    r'(?![A-Za-z0-9])'
    r'(?P<worker>\.[^\s"\'<>,|;\[\]{}()/\\?&=:]+)?'
)
_URL = re.compile(r'(?<![\w+.-])(?P<scheme>[A-Za-z][\w+.-]*://)(?P<netloc>[^\s"\'<>,|/?#{}()]+)(?P<path>[^\s"\'<>,|{}()]*)')
_HOST_ARGUMENT = re.compile(r'(?P<prefix>\bhost=[\'"]|\bresolve [\'"])(?P<host>[^\'"{}]+)')
_LOCAL_NAME = re.compile(
    r'(?<![\w.-])(?:[\w-]+\.)+(?:local|lan|home|internal|localdomain|intranet|arpa|duckdns\.org|ts\.net|fritz\.box)'
    r'(?![\w-])(?!\.\w)',
    re.IGNORECASE,
)
# Matches start only where a run starts: scanning from every position is quadratic and blocks all threads
_EMAIL = re.compile(r'(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+')
_MAC = re.compile(r'(?<![0-9A-Fa-f])(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f])')
_IPV4 = re.compile(r'(?<![0-9.vV])(?:\d{1,3}\.){3}\d{1,3}(?!\.?\d)')
_IPV6 = re.compile(r'(?<![0-9A-Za-z:])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f.]{0,4}){2,8}(?:%\w+)?(?![0-9A-Za-z:])')
_BEARER = re.compile(r'(?i)\b(bearer|basic|token) +[A-Za-z0-9._~+/=-]{8,}')
_BOT_TOKEN = re.compile(r'(?<!\d)\d{6,}:[A-Za-z0-9_-]{30,}')

# The value alternatives also match an unterminated string, so a cut-off reply does not leak
_JSON_PAIR = re.compile(
    r'"(?P<key>[^"\\\n]{1,40})"(?P<sep>\s*:\s*)(?P<value>"(?:\\.|[^"\\])*"?|[^,}\]\[{"\s][^,}\]]*)'
)
_BRACKET = re.compile(r'(?<![\w])(?P<key>[A-Za-z_]\w*)\[')
_BRACKET_END = re.compile(r'\](?=\s+(?:\w[\w ]*)?\[|\s*$|\s*["\'},|])')
# "ssid: name" and 'user "name"' as error messages write them
_NAMED = re.compile(
    r'(?<![\w"\'])(?P<key>[A-Za-z_]\w*)(?P<sep>\s*:\s*| (?=["\']))'
    r'(?P<value>"[^"\n]*"|\'[^\'\n]*\'|[^\s,|\[\]{}"\'][^,|\[\]{}"\'\n]*)'
)
_NAMED_KINDS = {'ssid', 'password', 'user', 'token', 'serial', 'hostname'}
_KEY_VALUE = re.compile(r'(?<!\w)(?P<key>(?:[A-Za-z]+ )?[A-Za-z_]\w*)=(?P<value>[^,|&\[\]"\'\n{}]+)')

_IP_KEYS = {
    'ip', 'ip4', 'ip6', 'ipv4', 'ipv6', 'ipaddr', 'ipaddress', 'hostip', 'staip', 'apip',
    'localip', 'gateway', 'netmask', 'subnet', 'dns',
}
_MAC_KEYS = {'mac', 'wifimac', 'stamac', 'apmac', 'ethmac', 'bssid'}
_USER_KEYS = {'worker', 'workername', 'stratumworker', 'wallet', 'address', 'btcaddress', 'payoutaddress'}
_HOST_KEYS = {'host', 'stratumhost', 'proxy', 'pool', 'server'}


def _kind(key):
    name = re.sub(r'[^a-z0-9]', '', str(key).lower())
    if name == 'leduser':
        return None
    if name in _MAC_KEYS or name.endswith(('macaddr', 'macaddress')):
        return 'mac'
    if 'ssid' in name:
        return 'ssid'
    if 'pass' in name or name.endswith('pwd'):
        return 'password'
    if any(t in name for t in ('token', 'secret', 'apikey', 'webhook')) or name.endswith('cert') \
            or name in ('auth', 'authorization', 'cookie'):
        return 'token'
    if name in _USER_KEYS or name.endswith(('user', 'username')):
        return 'user'
    if 'serial' in name or name in ('dna', 'sn'):
        return 'serial'
    if name in _IP_KEYS:
        return 'ip'
    if name.endswith('hostname') or name == 'displayname':
        return 'hostname'
    if name.endswith('url') or name in _HOST_KEYS:
        return 'host'
    return None


def _is_public_pool(host):
    host = host.lower().rstrip('.')
    return any(host == d or host.endswith('.' + d) for d in PUBLIC_POOL_DOMAINS)


def _is_redacted(value):
    return value.startswith('{redacted-')


class Redactor:
    """
    Redacts by key and by value pattern, and remembers what it removed.

    A value found once (a worker name under "user") is also removed where no key
    or pattern identifies it, such as in an error message. Call learn() on every
    input before redact() on any of them.
    """

    def __init__(self):
        self._known = {}

    def remember(self, value, ignore_case=False):
        value = str(value or '').strip()
        if len(value) < 3 or (value.isdigit() and len(value) < 6) or _is_redacted(value):
            return
        if value.lower() in GENERIC_VALUES or _is_public_pool(value):
            return
        self._known[value] = self._known.get(value, False) or ignore_case

    def remember_field(self, key, value):
        """Register a stored value under the key that says what it is."""
        if value not in (None, ''):
            self._by_key(_kind(key), str(value))

    def learn(self, text):
        self.redact(text)

    def redact(self, text):
        if not text:
            return ''
        text = str(text).replace('\x00', '')
        try:
            parsed = json.loads(text)
        except (ValueError, RecursionError):
            parsed = None
        if isinstance(parsed, (dict, list)):
            return json.dumps(self._walk(parsed), indent=2, ensure_ascii=False)
        return self._text(text)

    def _walk(self, node, key=None):
        kind = _kind(key) if key is not None else None
        if kind and node not in (None, '', [], {}) and not isinstance(node, bool):
            if kind != 'host':
                if isinstance(node, (str, int, float)):
                    return self._by_key(kind, str(node))
                return f'{{redacted-{kind}}}'
            if isinstance(node, str):
                return self._by_key(kind, node)
        if isinstance(node, dict):
            return {self._text(str(k)): self._walk(v, k) for k, v in node.items()}
        if isinstance(node, list):
            return [self._walk(item, key) for item in node]
        if isinstance(node, str):
            return self._text(node)
        return node

    def _by_key(self, kind, value):
        if kind is None or not value or _is_redacted(value):
            return value
        if kind == 'host':
            return self._host_value(value)
        if kind == 'user':
            return self._user_value(value)
        self.remember(value, ignore_case=kind in ('mac', 'hostname', 'ssid', 'serial'))
        return f'{{redacted-{kind}}}'

    def _user_value(self, value):
        self.remember(value)
        first, dot, rest = value.partition('.')
        self.remember(first)
        self.remember(rest)
        if _WALLET.match(first):
            return '{redacted-wallet}' + ('.{redacted-worker}' if dot else '')
        return '{redacted-user}'

    def _host_value(self, value):
        if '://' in value:
            return self._text(value)
        match = re.fullmatch(r'(?P<host>[^/:@\s]+)(?P<port>:\d+)?(?P<path>/.*)?', value.strip())
        if not match:
            return '{redacted-host}'
        if _is_public_pool(match['host']):
            return self._text(value)
        self.remember(match['host'], ignore_case=True)
        path = '/{redacted-path}' if match['path'] not in (None, '/') else ''
        return '{redacted-host}' + (match['port'] or '') + path

    def _url(self, match):
        netloc, path = match['netloc'], match['path']
        tail = ''
        if not path and netloc.endswith(']') and '[' not in netloc:
            netloc, tail = netloc[:-1], ']'
        userinfo, at, hostport = netloc.rpartition('@')
        if at:
            for part in userinfo.split(':'):
                self.remember(part)
        parts = re.fullmatch(r'(?P<host>\[[^\]]*\]|[^:\[\]]+)(?P<port>:\d+)?(?P<rest>.*)', hostport)
        if not parts:
            return match['scheme'] + '{redacted-host}' + tail
        if _is_public_pool(parts['host']):
            return match['scheme'] + hostport + path + tail
        self.remember(parts['host'].strip('[]'), ignore_case=True)
        if path not in ('', '/'):
            path = '/{redacted-path}'
        return match['scheme'] + '{redacted-host}' + (parts['port'] or '') + path + tail

    def _pair(self, match):
        kind = _kind(match['key'])
        raw = match['value']
        quoted = raw.startswith('"')
        value = raw[1:-1] if quoted and len(raw) > 1 and raw.endswith('"') else raw.lstrip('"')
        value = value.strip()
        if not kind or not value or value in ('true', 'false', 'null'):
            return match[0]
        return f'"{match["key"]}"{match["sep"]}"{self._by_key(kind, value)}"'

    def _brackets(self, text):
        out, done = [], 0
        for match in _BRACKET.finditer(text):
            kind = _kind(match['key'])
            if not kind or match.start() < done:
                continue
            end = _BRACKET_END.search(text, match.end())
            stop = end.start() if end else len(text)
            out.append(text[done:match.end()])
            out.append(self._by_key(kind, text[match.end():stop]))
            done = stop
        out.append(text[done:])
        return ''.join(out)

    def _key_value(self, match):
        kind = _kind(match['key'])
        value = match['value'].strip()
        if not kind or not value:
            return match[0]
        return f'{match["key"]}={self._by_key(kind, value)}'

    def _named(self, match):
        kind = _kind(match['key'])
        value = match['value']
        if kind not in _NAMED_KINDS:
            return match[0]
        quote = value[0] if value[0] in '"\'' else ''
        tail = ''
        if quote:
            value = value[1:-1]
        elif kind != 'ssid':
            # Only a network name has spaces; keep the words that follow other values
            value, space, rest = value.partition(' ')
            tail = space + rest
        if not value:
            return match[0]
        return f'{match["key"]}{match["sep"]}{quote}{self._by_key(kind, value)}{quote}{tail}'

    def _wallet(self, match):
        address = match['address']
        # Legacy addresses mix digits and capitals; long plain words do not
        if address[0] in '123mn' and not (any(c.isdigit() for c in address) and any(c.isupper() for c in address)):
            return match[0]
        self.remember(address)
        if match['worker']:
            self.remember(match['worker'][1:])
            return '{redacted-wallet}.{redacted-worker}'
        return '{redacted-wallet}'

    def _ipv6(self, match):
        candidate = match[0]
        if len(candidate) < 3:
            return candidate
        try:
            ipaddress.IPv6Address(candidate.split('%')[0])
        except ValueError:
            return candidate
        return '{redacted-ip}'

    def _replace_known(self, text):
        for ignore_case in (True, False):
            values = sorted((v for v, ic in self._known.items() if ic is ignore_case), key=len, reverse=True)
            if not values:
                continue
            pattern = r'(?<![A-Za-z0-9])(?:' + '|'.join(map(re.escape, values)) + r')(?![A-Za-z0-9])'
            text = re.sub(pattern, '{redacted-value}', text, flags=re.IGNORECASE if ignore_case else 0)
        return text

    def _text(self, text):
        text = _BEARER.sub(r'\1 {redacted-token}', text)
        text = _JSON_PAIR.sub(self._pair, text)
        text = self._brackets(text)
        text = _KEY_VALUE.sub(self._key_value, text)
        text = _NAMED.sub(self._named, text)
        text = _WALLET.sub(self._wallet, text)
        text = _URL.sub(self._url, text)
        text = _HOST_ARGUMENT.sub(lambda m: m['prefix'] + self._host_value(m['host']), text)
        text = _EMAIL.sub('{redacted-email}', text)
        text = _LOCAL_NAME.sub('{redacted-host}', text)
        text = _BOT_TOKEN.sub('{redacted-token}', text)
        text = _MAC.sub('{redacted-mac}', text)
        text = _IPV6.sub(self._ipv6, text)
        text = _IPV4.sub('{redacted-ip}', text)
        return self._replace_known(text)
