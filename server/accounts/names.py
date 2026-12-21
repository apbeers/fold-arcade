"""Random friendly player names (an adjective and a creature, e.g. "Mossy Wren"), colours and icons."""

import secrets

ADJECTIVES = [
    "Mossy", "Brave", "Sunny", "Quiet", "Clever", "Rusty", "Misty", "Lucky", "Nimble", "Gentle",
    "Fuzzy", "Bold", "Cosy", "Dusky", "Frosty", "Glimmer", "Happy", "Jolly", "Kindly", "Lively",
    "Merry", "Noble", "Plucky", "Rosy", "Silver", "Swift", "Tidy", "Velvet", "Witty", "Zesty",
    "Amber", "Breezy", "Cheery", "Dapper", "Eager", "Golden", "Hazel", "Mellow", "Pebbly", "Sprightly",
]
CREATURES = [
    "Wren", "Otter", "Badger", "Heron", "Fox", "Lynx", "Moth", "Newt", "Owl", "Puffin",
    "Quail", "Robin", "Stoat", "Toad", "Vole", "Wombat", "Yak", "Beetle", "Crane", "Dormouse",
    "Ferret", "Gecko", "Hare", "Ibis", "Kestrel", "Lark", "Marten", "Narwhal", "Pika", "Raven",
    "Salamander", "Tortoise", "Walrus", "Finch", "Hedgehog", "Mole", "Panda", "Sparrow", "Tapir", "Shrew",
]

NAME_MAX = 24


def random_name():
    return f"{secrets.choice(ADJECTIVES)} {secrets.choice(CREATURES)}"


def clean_name(value):
    """A player-chosen name: 1-24 visible characters, spaces collapsed. Raises ValueError."""
    if not isinstance(value, str):
        raise ValueError("name must be text")
    name = " ".join("".join(ch for ch in value if ch.isprintable()).split())
    if not 1 <= len(name) <= NAME_MAX:
        raise ValueError(f"name must be 1 to {NAME_MAX} characters")
    return name


COLORS = [
    "#e4572e", "#f3a712", "#a8c256", "#29bf12", "#17bebb", "#2e86ab", "#4062bb",
    "#8e44ad", "#d81e5b", "#f18f01", "#6c757d", "#795548",
]
COLOR_RE = r"^#[0-9a-f]{6}$"
ICON_RE = r"^[a-z0-9-]{1,24}$"


def random_color():
    return secrets.choice(COLORS)


def icon_for(name):
    """The default icon: the creature in the name ("Mossy Wren" -> "wren")."""
    return name.split()[-1].lower()
