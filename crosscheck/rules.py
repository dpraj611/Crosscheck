"""Each cue contributes once per case. The point values are explicit policy choices."""
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Rule:
    key: str
    label: str
    points: int
    pattern: str
    explanation: str


RULES = (
    Rule("authority", "Authority claim", 5,
         r"(?:IT|tech|technical) (?:help ?desk|support|department|team)|security (?:team|department)|"
         r"(?:your |the |our )?(?:CEO|CFO|chief financial officer|finance director|bank manager)",
         "A job title can add credibility to a request. The title alone does not verify identity."),
    Rule("urgency", "Time pressure", 10,
         r"(?:in|within|next) (?:the )?(?:next )?(?:\d+|five|ten|two) (?:minute|min|hour|second)s?|"
         r"immediately|right (?:away|now)|urgent(?:ly)?|asap|before noon|by end of day|"
         r"(?:account|access) (?:will be|is about to be) (?:locked|suspended|closed)",
         "A short deadline can discourage independent checks. A deadline alone is weak evidence."),
    Rule("bypass", "Verification bypass", 15,
         r"no (?:call ?back|approval|verification)(?: is)? (?:needed|required|necessary)|"
         r"(?:skip|bypass|avoid) (?:the |our |your )?(?:usual |normal |second )?(?:approval|call ?back|verification|checks?)|"
         r"(?:do not|don['’]t) (?:call (?:me )?back|contact (?:IT|support)|verify)",
         "The request discourages an independent check that could confirm the sender's identity."),
    Rule("secrecy", "Secrecy request", 15,
         r"keep (?:it|this) (?:a secret|private|confidential|between us)|"
         r"(?:don['’]t|do not) (?:tell|mention (?:it|this) to) (?:anyone|the team|your manager)",
         "A request for secrecy can isolate the recipient from colleagues who could verify the request."),
    Rule("secret", "Credential request", 60,
         r"(?:read(?: out| back)?|share|send|forward|give|tell|confirm|provide|repeat|enter|type|verify|reply with|need)"
         r"(?: (?:to|me|us|your|my|the|that|this|a|an|new|current|security|verification|login|access|"
         r"one[ -]time|six[ -]digit|\d[ -]digit|2fa|mfa|sms|authentication|bank|temporary|email|pin)){0,7}"
         r" (?:password|passcode|otp|pin|code|credentials|recovery phrase)s?|"
         r"what(?:['’]s| is) (?:your|the) (?:otp|password|passcode|pin|verification code)",
         "Someone asks for a secret that could grant account access. This cue alone reaches the alert threshold."),
    Rule("payment", "Payment request", 40,
         r"(?:new|changed|different|updated|replacement) (?:bank |receiving |beneficiary )?(?:account|details|routing number)|"
         r"(?:wire|transfer|send|release|approve|redirect|process) (?:the |a |this )?(?:money|funds|payment|transfer|deposit|wire)|"
         r"(?:purchase|buy|send) (?:some |the )?gift cards?",
         "A change in payment instructions or a request to move funds deserves a separate approval check."),
    Rule("remote", "Remote access", 50,
         r"(?:grant|allow|enable|give) (?:me |us )?remote (?:access|control)|"
         r"(?:start|open|install) (?:a |the )?(?:remote desktop|remote support|screen sharing)(?: session| tool)?",
         "Remote control can expose sensitive information or give another person access to your device."),
)

# A limited guard for common safety reminders. It cannot understand all negation or quotes.
NEGATION = re.compile(r"(?:never|don['’]t|do not|won['’]t|will not|must not|should not|"
                      r"shouldn['’]t|cannot|can['’]t|refuse to|not to|stop) (?:ever )?$", re.I)
PATTERNS = [(rule, re.compile(r"\b(?:" + rule.pattern + r")\b", re.I)) for rule in RULES]


def matches(text):
    for rule, pattern in PATTERNS:
        for hit in pattern.finditer(text):
            if not NEGATION.search(text[:hit.start()]):
                yield rule, hit
                break
