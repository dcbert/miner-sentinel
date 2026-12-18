"""Frequency and voltage limits read from an AxeOS device (GET /api/system/asic)."""

from __future__ import annotations

from typing import Any


def _numbers(values: Any) -> list[float]:
    out: list[float] = []
    for v in values if isinstance(values, (list, tuple)) else []:
        try:
            f = float(v)
        except (TypeError, ValueError):
            continue
        if f > 0:
            out.append(f)
    return sorted(set(out))


def _num(value: Any) -> float | None:
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f if f > 0 else None


def parse_asic_limits(asic: dict[str, Any]) -> dict[str, Any]:
    """Normalise an AxeOS asic reply.

    The allowed range is the span of the option list, further narrowed by the
    absolute limits when the firmware reports them. The option lists are a hard
    cap: an absolute maximum above the largest option is never used.
    """
    if not isinstance(asic, dict):
        raise ValueError('device returned no limits')
    freq_opts = _numbers(asic.get('frequencyOptions'))
    volt_opts = _numbers(asic.get('voltageOptions'))
    default_f = _num(asic.get('defaultFrequency'))
    default_v = _num(asic.get('defaultVoltage'))
    abs_max_f = _num(asic.get('absMaxFrequency'))
    abs_min_v = _num(asic.get('absMinVoltage'))
    abs_max_v = _num(asic.get('absMaxVoltage'))

    if not freq_opts and default_f:
        freq_opts = [default_f]
    if not volt_opts and default_v:
        volt_opts = [default_v]
    if not freq_opts or not volt_opts:
        raise ValueError('device did not report frequency and voltage limits')

    max_f = freq_opts[-1] if abs_max_f is None else min(freq_opts[-1], abs_max_f)
    min_v = volt_opts[0] if abs_min_v is None else max(volt_opts[0], abs_min_v)
    max_v = volt_opts[-1] if abs_max_v is None else min(volt_opts[-1], abs_max_v)

    return {
        'asic_model': asic.get('ASICModel'),
        'device_model': asic.get('deviceModel'),
        'asic_count': int(asic.get('asicCount') or 1),
        'default_frequency': default_f,
        'default_voltage': default_v,
        'frequency_options': [int(f) if f == int(f) else f for f in freq_opts if f <= max_f],
        'voltage_options': [int(v) if v == int(v) else v for v in volt_opts if min_v <= v <= max_v],
        'min_frequency': freq_opts[0],
        'max_frequency': max_f,
        'min_voltage': min_v,
        'max_voltage': max_v,
    }


def check_frequency(limits: dict[str, Any], mhz: float) -> None:
    if limits.get('default_frequency') is not None and float(mhz) == limits['default_frequency']:
        return
    if not limits['min_frequency'] <= float(mhz) <= limits['max_frequency']:
        raise ValueError(
            f"Frequency {mhz:g} MHz is outside the device limits "
            f"({limits['min_frequency']:g}-{limits['max_frequency']:g} MHz)"
        )


def check_voltage(limits: dict[str, Any], millivolts: float) -> None:
    if limits.get('default_voltage') is not None and float(millivolts) == limits['default_voltage']:
        return
    if not limits['min_voltage'] <= float(millivolts) <= limits['max_voltage']:
        raise ValueError(
            f"Voltage {millivolts:g} mV is outside the device limits "
            f"({limits['min_voltage']:g}-{limits['max_voltage']:g} mV)"
        )
