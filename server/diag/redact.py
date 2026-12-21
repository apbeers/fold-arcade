"""Nothing secret goes into a log: codes (private, friend, invite, add-me), links carrying them, device
tokens and other long secrets, SDP and ICE candidates, IP addresses and emails are replaced. The kit does the
same before a phone sends anything (kit/clientlog.js); this is the server's own check. Chat text is never
passed to the log at all."""

import re

from accounts.codes import WORDS

_WORDS = frozenset(WORDS)
_SDP = re.compile(r"(?:^|\n|\\n)v=0(?:\r|\n|\\r|\\n)|a=candidate|a=ice-|a=fingerprint|candidate:\S+ \d")
_LINK = re.compile(r"#[pwfaPWFA]=[^\s\"'&]*")
_BEARER = re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+")
_LONG = re.compile(r"(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{32,}(?![A-Za-z0-9_-])")
_UUID = re.compile(r"[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}")
_IPV4 = re.compile(r"(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])")
_IPV6 = re.compile(
    r"(?<![\w:])(?:(?:[0-9a-fA-F]{1,4}:){4,7}[0-9a-fA-F]{1,4}"
    r"|(?:[0-9a-fA-F]{1,4}:)*[0-9a-fA-F]{0,4}::(?:[0-9a-fA-F]{1,4}:)*[0-9a-fA-F]{0,4})(?![\w:])"
)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_ALPHA = re.compile(r"[A-Za-z]+")
_GAP = re.compile(r"(?:[^A-Za-z0-9]|%20|%2[Dd]){1,8}\Z")


def _codes(text):
    """Three or more words from the code list in a row, however they're joined: a code."""
    out, run, last = [], [], 0

    def close():
        nonlocal last
        if len(run) >= 3:
            out.append(text[last:run[0][0]] + "[code]")
            last = run[-1][1]
        run.clear()

    for m in _ALPHA.finditer(text):
        if m.group().lower() not in _WORDS:
            close()
            continue
        if run and not _GAP.match(text, run[-1][1], m.start()):
            close()
        run.append((m.start(), m.end()))
    close()
    out.append(text[last:])
    return "".join(out)


def redact(text):
    if not isinstance(text, str):
        text = str(text)
    if _SDP.search(text):
        return "[sdp]"
    text = _LINK.sub("[link]", text)
    text = _BEARER.sub("Bearer [token]", text)
    text = _codes(text)
    text = _LONG.sub(lambda m: m.group() if _UUID.fullmatch(m.group()) else "[secret]", text)
    text = _IPV4.sub("[ip]", text)
    text = _IPV6.sub("[ip]", text)
    return _EMAIL.sub("[email]", text)


# detail keys whose values are never kept, whatever they hold
BANNED = frozenset("code invite token secret password authorization cookie sdp candidate text chat link data ip".split())


def clean(value, depth=0, max_len=600):
    """A small, safe, JSON-able copy of a log detail."""
    if value is None or isinstance(value, bool | int | float):
        return value
    if isinstance(value, dict):
        if depth > 2:
            return "…"
        return {redact(str(k))[:40]: clean(v, depth + 1, max_len) for k, v in list(value.items())[:30]
                if str(k).lower() not in BANNED}
    if isinstance(value, list | tuple):
        if depth > 2:
            return "…"
        return [clean(v, depth + 1, max_len) for v in list(value)[:20]]
    return redact(redact(str(value))[: max_len])
