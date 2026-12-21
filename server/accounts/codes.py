"""Word codes people can read aloud, type or scan: private player codes (6 words), friend codes (5 words,
safe to share), world invites (4 words) and
"add me" codes (3 words), from one list of 256 short words (8 bits a word). Normalising accepts any
case, spaces, dots or dashes between words, so "Otter maple  BRAVE" == "otter-maple-brave"."""

import re
import secrets

WORDS = """
acorn amber anchor apple arrow aspen autumn badge bagel bamboo banjo barley basil beach kitten bean
berry birch biscuit blaze bloom blossom bramble branch breeze brick bridge brook bubble bucket bunny butter
cabin cactus camel candle canoe canyon carrot castle cedar cello cherry chess cider citrus clay cliff
clover cobalt cocoa comet copper coral cotton cougar crane crayon cricket crystal cupcake daisy dawn delta
denim desert dingo dolphin donut dragon dream drum dune eagle echo elbow elm ember emerald engine falcon
fawn feather fern fiddle fig finch flame flint flute forest fossil fox frost fudge galaxy garden garnet
gecko ginger glacier glider globe goose granite grape gravel guitar gull harbor harp hazel heron hickory
hill honey horizon hummus igloo indigo iris island ivory ivy jacket jade jaguar jasmine jelly jewel
jigsaw juniper kayak kettle kiwi koala lagoon lantern lark laurel lava lemon lilac lily lime linen
lotus lunar magnet mango maple marble meadow melon meteor mint mitten moose moss muffin nectar nest
noodle nutmeg oak oasis ocean olive onyx orbit orchid otter owl paddle panda papaya parrot peach pebble
pepper pickle pine planet plum pocket polar pony poppy prairie pretzel puffin pumpkin quail quartz quill
rabbit radish rain raven reef ribbon river robin rocket ruby saddle saffron sage salmon sand satin
school scarf shell sierra silver sky slate sleet snow sparrow spruce squid star stone storm summer sun
swan taco teal thistle thunder tiger timber toast topaz tulip tundra turtle valley velvet violet volcano
waffle walnut walrus willow window winter wizard wolf yarn zebra zinc zipper
""".split()
assert len(WORDS) == 256 and len(set(WORDS)) == 256
WORD_SET = frozenset(WORDS)

PLAYER_WORDS = 6  # 48 bits: signs a device in as the player (PRIVATE: never shared)
FRIEND_WORDS = 5  # 40 bits: lets someone add the player as a friend, nothing else (safe to share)
INVITE_WORDS = 4  # 32 bits: joins a world (revocable)
LINK_WORDS = 3  # 24 bits: an "add me" request, lives 10 minutes, approved by a signed-in device


def make(n):
    return "-".join(secrets.choice(WORDS) for _ in range(n))


def normalize(text, n=None):
    """The canonical code ("w1-w2-..."), or None if it isn't n known words (any count when n is None)."""
    if not isinstance(text, str) or len(text) > 200:
        return None
    parts = [p for p in re.split(r"[^a-z]+", text.lower()) if p]
    if not parts or (n is not None and len(parts) != n) or any(p not in WORD_SET for p in parts):
        return None
    return "-".join(parts)
