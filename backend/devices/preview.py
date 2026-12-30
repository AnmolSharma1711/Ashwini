"""Live, non-diagnostic PPG estimates. Raw samples never enter measurement history."""
from math import sqrt
from statistics import mean, median

from rest_framework import serializers

RATE = 25
WINDOW = RATE * 4


class PreviewSerializer(serializers.Serializer):
    session_id = serializers.IntegerField(min_value=1, max_value=2**63-1)
    patient_id = serializers.IntegerField(min_value=1, max_value=2**63-1)
    sequence = serializers.IntegerField(min_value=1, max_value=65535)
    stage = serializers.ChoiceField(choices=("sampling", "no_contact", "adjusting", "temperature"))
    ir = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=262143),
                               max_length=WINDOW, required=False, default=list)
    red = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=262143),
                                max_length=WINDOW, required=False, default=list)
    heart_rate = serializers.IntegerField(min_value=1, max_value=500, required=False)
    spo2 = serializers.IntegerField(min_value=1, max_value=100, required=False)

    def validate(self, data):
        n = len(data["ir"])
        if n != len(data["red"]) or (n > 0) != (data["stage"] == "sampling"):
            raise serializers.ValidationError("Expected a matching optical sample pair at each point.")
        if ("heart_rate" in data) != ("spo2" in data) or ("spo2" in data and n != WINDOW):
            raise serializers.ValidationError("Estimates require a full window.")
        return data


def waveform(samples):
    """Remove linear drift, then apply a symmetric five-point smoothing kernel."""
    mid = (len(samples) - 1) / 2
    dc = mean(samples)
    trend = sum((i - mid) * (y - dc) for i, y in enumerate(samples))
    slope = trend / sum((i - mid)**2 for i in range(len(samples)))
    ac = [dc + slope * (i - mid) - y for i, y in enumerate(samples)]
    return [(a + 4*b + 6*c + 4*d + e) / 16
            for a, b, c, d, e in zip(ac, ac[1:], ac[2:], ac[3:], ac[4:])]


def pulse_peaks(trace, rms):
    # Use local maxima on the inverted IR trace. Suppress close secondary peaks.
    peaks = []
    for i in range(1, len(trace)-1):
        if trace[i] < rms * 0.5 or not trace[i-1] < trace[i] >= trace[i+1]:
            continue
        if peaks and i - peaks[-1] < 7:
            if trace[i] > trace[peaks[-1]]:
                peaks[-1] = i
        else:
            peaks.append(i)
    return peaks


def make_preview(data):
    n = len(data["ir"])
    result = dict(sequence=data["sequence"], stage=data["stage"], sample_hz=RATE,
                  quality="acquiring" if n else data["stage"], wave=[],
                  perfusion_index=None, interval_ms=None, heart_rate=None, spo2=None)
    if n < RATE:
        return result
    x, y = waveform(data["ir"]), waveform(data["red"])
    result["wave"] = [round(value, 1) for value in x]
    if n != WINDOW:
        return result
    result["quality"] = "weak"
    xx, yy = sum(v*v for v in x), sum(v*v for v in y)
    if not xx or not yy:
        return result
    correlation = sum(a*b for a, b in zip(x, y)) / sqrt(xx*yy)
    rms = sqrt(xx / len(x))
    if correlation < 0.70 or rms < 5:
        return result
    peaks = pulse_peaks(x, rms)
    if len(peaks) < 3:
        return result
    intervals = [b-a for a, b in zip(peaks, peaks[1:])]
    period = median(intervals)
    if max(abs(t-period) for t in intervals) > 0.30 * period:
        return result
    # Median beat excursion / IR baseline. Intervals use sample positions,
    # independent of network arrival times and the reported heart rate.
    amplitudes = [min(x[a], x[b]) - min(x[a:b]) for a, b in zip(peaks, peaks[1:])]
    pi = round(100 * median(amplitudes) / mean(data["ir"]), 3)
    if not 0 < pi <= 100:
        return result
    result.update(quality="good" if correlation >= 0.85 else "fair",
                  perfusion_index=pi, interval_ms=round(period * 1000 / RATE))
    if "heart_rate" in data:
        result.update(heart_rate=data["heart_rate"], spo2=data["spo2"])
    return result
