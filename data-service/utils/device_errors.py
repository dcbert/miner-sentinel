"""Plain sentences for device errors. The full exception belongs in the log, not in the UI."""

from __future__ import annotations

import json

import psycopg2
import requests


def connection_error_sentence(error: BaseException, address: str | None = None, port=None) -> str | None:
    """
    One sentence for a network or reply error, or None for any other error.

    address may carry its own port ("192.168.1.5:8080"), which then wins over port.
    """
    host = address or 'the miner'
    if host.count(':') == 1:
        host, port = host.split(':')
    where = f' on port {port}' if address and port else ''
    subject = host if address else 'The miner'

    if isinstance(error, requests.exceptions.HTTPError):
        code = getattr(error.response, 'status_code', None)
        return (
            f'{subject}{where} answered with HTTP error {code or "unknown"}. '
            'Check that the make matches the miner.'
        )
    if isinstance(error, json.JSONDecodeError):
        return f'The reply from {host}{where} could not be read. Check that the make matches the miner.'
    if isinstance(error, requests.exceptions.ReadTimeout):
        return f'{subject}{where} did not answer in time. Check the miner and your network.'
    if not isinstance(error, OSError):
        return None

    text = str(error)
    if isinstance(error, ConnectionRefusedError) or 'Connection refused' in text:
        return f'{subject} refused the connection{where}. Check that the IP and port belong to the miner.'
    return f'No answer from {host}{where}. Check the IP and that the miner is on.'


def describe_device_error(error: BaseException, address: str | None = None, port=None) -> str:
    """Like connection_error_sentence, but always returns a sentence."""
    sentence = connection_error_sentence(error, address, port)
    if sentence:
        return sentence
    if isinstance(error, psycopg2.Error):
        return f'Could not save the data from {address or "the miner"}. See the data-service log.'
    return f'Could not read data from {address or "the miner"}. See the data-service log.'
