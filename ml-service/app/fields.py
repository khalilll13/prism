"""What a form value is, and how to turn a value into plain words for the reasons."""
from dataclasses import dataclass, field


class InputError(ValueError):
    """A value is missing or impossible. The API answers 422 with this message."""

    def __init__(self, message, fields=None):
        super().__init__(message)
        self.message = message
        self.fields = fields or []


@dataclass
class Field:
    key: str                          # name in the form and in the request
    label: str                        # shown to the GP
    unit: str = ""
    required: bool = True
    kind: str = "number"              # number | yes_no | choice | score
    options: dict = field(default_factory=dict)   # choice: form value -> model code
    column: str | None = None         # model column it feeds (None: used to compute another column)
    from_patient: bool = False        # age and sex come from the patient file
    limits: tuple | None = None       # accepted range when the training range doesn't apply


def describe_number(name, value, unit, normal, words=("Low", "Normal", "High")):
    """'High serum creatinine (10.8 mg/dL)', 'Normal haemoglobin (14.2 g/dL)'."""
    low, high = normal
    word = words[0] if value < low else words[2] if value > high else words[1]
    shown = f"{value:g}"
    return f"{word} {name} ({shown}{' ' + unit if unit else ''})".strip()


def read_number(values, f: Field):
    """The value as a float, or None when it is empty. Raises InputError when it isn't a number."""
    raw = values.get(f.key)
    if raw is None or raw == "":
        return None
    try:
        return float(raw)
    except (TypeError, ValueError):
        raise InputError(f"{f.label}: “{raw}” is not a number.", [f.key])


def read_yes_no(values, f: Field):
    raw = values.get(f.key)
    if raw is None or raw == "":
        return None
    if raw in (True, 1, "1", "yes", "true", "True"):
        return 1
    if raw in (False, 0, "0", "no", "false", "False"):
        return 0
    raise InputError(f"{f.label}: answer yes or no.", [f.key])


def read_choice(values, f: Field):
    raw = values.get(f.key)
    if raw is None or raw == "":
        return None
    key = str(raw)
    if key not in f.options:
        allowed = ", ".join(f.options)
        raise InputError(f"{f.label}: “{raw}” is not one of {allowed}.", [f.key])
    return f.options[key]


def read(values, f: Field):
    """Read one form value according to its kind."""
    if f.kind == "yes_no":
        return read_yes_no(values, f)
    if f.kind == "choice":
        return read_choice(values, f)
    number = read_number(values, f)
    if number is not None and f.kind == "score" and number not in (0, 1, 2, 3):
        raise InputError(f"{f.label}: score it 0, 1, 2 or 3.", [f.key])
    return number


def is_empty(value):
    return value is None or value == ""


def check_required(values, fields):
    """422 when a required value is missing, naming every missing value at once."""
    missing = [f for f in fields if f.required and is_empty(values.get(f.key))]
    if missing:
        names = ", ".join(f.label.lower() if not f.label.isupper() else f.label for f in missing)
        raise InputError(f"Missing: {names}.", [f.key for f in missing])
