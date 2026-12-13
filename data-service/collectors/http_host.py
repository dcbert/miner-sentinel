def http_host(ip_address: str, port=None) -> str:
    """Host part of a miner URL; port 80 or no port gives the bare IP."""
    if port and int(port) not in (80, 0):
        return f'{ip_address}:{int(port)}'
    return ip_address
