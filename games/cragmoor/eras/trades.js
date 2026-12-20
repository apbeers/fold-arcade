// The trades of the eras' towns and cities (eras/README.md): who keeps a shop, what they buy and sell, what
// stands in their shop and what their chests hold. Shared by every era: an era lists the ones its towns have
// (`trades`), and villagers.js adds them to the classic trades (farmer, smith, fisher, ...), which any era may
// list too. Pure data: things by key (defs.js B and I: 'bread', 'iron', 'lantern'; 'pick:3' a tool of a
// tier), resolved by villagers.js.
//
//   key: { name, color (a wool colour, defs.js COLORS), loot (structures.js LOOT 'village_<loot>'),
//          inside: [block keys for the shop], sign (a word for the shop's sign), offers: [[give, n, get, n, kind?]] }
// Offers are [what you give, how many, what you get, how many]; 'coin' is a Moorcoin.

export const TRADES = {
  baker: { name: 'Baker', color: 4, loot: 'cook', inside: ['pot', 'hay'], offers: [['grain', 10, 'coin', 1], ['coin', 1, 'bread', 3], ['coin', 2, 'pie', 2], ['coin', 2, 'honeycake', 2], ['egg', 6, 'coin', 1]] },
  butcher: { name: 'Butcher', color: 2, loot: 'cook', inside: ['barrel', 'campfire'], offers: [['rawmeat', 6, 'coin', 1], ['coin', 1, 'roast', 3], ['coin', 2, 'stew', 2], ['hide', 4, 'coin', 1]] },
  potter: { name: 'Potter', color: 3, loot: 'cook', inside: ['clay', 'forge'], offers: [['clay', 8, 'coin', 1], ['coin', 2, 'amphora', 1], ['coin', 1, 'vase', 1], ['coin', 1, 'potbloom', 1], ['coin', 1, 'jar', 3]] },
  weaver: { name: 'Weaver', color: 8, loot: 'shepherd', inside: ['wool_white', 'wool_red', 'wool_blue'], offers: [['wool_white', 8, 'coin', 1], ['coin', 2, 'rug', 1], ['coin', 2, 'curtains', 1], ['coin', 1, 'dye_purple', 3], ['coin', 3, 'banner', 1]] },
  tailor: { name: 'Tailor', color: 10, loot: 'shepherd', inside: ['wool_blue', 'workbench'], offers: [['silk', 4, 'coin', 1], ['coin', 3, 'helm:hide', 1], ['coin', 4, 'coat:hide', 1], ['coin', 1, 'dye_yellow', 3]] },
  carpenter: { name: 'Carpenter', color: 3, loot: 'farmer', inside: ['workbench', 'ashlog'], offers: [['ashlog', 8, 'coin', 1], ['coin', 2, 'chair', 1], ['coin', 3, 'table', 1], ['coin', 2, 'crate', 1], ['coin', 1, 'door', 2], ['coin', 3, 'cupboard', 1]] },
  mason: { name: 'Mason', color: 1, loot: 'smith', inside: ['stonebrick', 'workbench'], offers: [['stone', 16, 'coin', 1], ['coin', 1, 'stonebrick', 8], ['coin', 1, 'cobbles', 8], ['coin', 2, 'marble', 4], ['coin', 2, 'stonelantern', 1]] },
  merchant: { name: 'Merchant', color: 11, loot: 'cartographer', inside: ['chest', 'barrel'], offers: [['coin', 3, 'compass', 1], ['coin', 2, 'lantern', 2], ['coin', 4, 'saddle', 1], ['copper', 6, 'coin', 1], ['coin', 2, 'crate', 1], ['coin', 6, 'tmap', 1]] },
  jeweller: { name: 'Jeweller', color: 5, loot: 'cartographer', inside: ['crystal', 'chest'], offers: [['shard', 2, 'coin', 2], ['sunstone', 1, 'coin', 3], ['coin', 4, 'sunstone', 1], ['coin', 3, 'giltstone', 4]] },
  apothecary: { name: 'Apothecary', color: 7, loot: 'cook', inside: ['pot', 'potfern'], offers: [['berries', 8, 'coin', 1], ['honey', 2, 'coin', 1], ['coin', 3, 'brew', 1, 0], ['coin', 3, 'brew', 1, 2], ['coin', 2, 'jar', 4]] },
  brewer: { name: 'Innkeeper', color: 4, loot: 'cook', inside: ['barrel', 'barrel', 'pot'], offers: [['grain', 8, 'coin', 1], ['apple', 6, 'coin', 1], ['coin', 1, 'stew', 1], ['coin', 2, 'fishstew', 2], ['coin', 1, 'bread', 3]] },
  priest: { name: 'Priest', color: 0, loot: 'cartographer', inside: ['lantern'], offers: [['honey', 2, 'coin', 1], ['coin', 3, 'brew', 1, 0], ['coin', 2, 'book', 1, 8], ['coin', 1, 'lantern', 2]] },
  scribe: { name: 'Scribe', color: 10, loot: 'cartographer', inside: ['bookshelf', 'workbench'], offers: [['feather', 6, 'coin', 1], ['coin', 2, 'book', 1, 1], ['coin', 2, 'book', 1, 13], ['coin', 4, 'map', 1], ['coin', 2, 'itemframe', 1]] },
  guard: { name: 'Guard', color: 9, loot: 'smith', inside: ['chest'], offers: [['coal', 8, 'coin', 1], ['coin', 1, 'arrow', 8], ['coin', 3, 'bow', 1], ['coin', 4, 'shield', 1]] },
  sailor: { name: 'Sailor', color: 9, loot: 'fisher', inside: ['barrel'], offers: [['silverfin', 5, 'coin', 1], ['reefdarter', 4, 'coin', 1], ['coin', 3, 'boat', 1], ['coin', 2, 'rod', 1], ['coin', 6, 'tmap', 1]] },
  shipwright: { name: 'Shipwright', color: 3, loot: 'fisher', inside: ['workbench', 'darklog'], offers: [['pinelog', 8, 'coin', 1], ['coin', 3, 'boat', 1], ['coin', 1, 'fence', 6], ['coin', 2, 'barrel', 2]] },
  armourer: { name: 'Armourer', color: 1, loot: 'smith', inside: ['forge', 'chest'], offers: [['iron', 3, 'coin', 1], ['coin', 5, 'helm:iron', 1], ['coin', 8, 'coat:iron', 1], ['coin', 4, 'shield', 1], ['coin', 6, 'sword:3', 1]] },
  fletcher: { name: 'Fletcher', color: 6, loot: 'smith', inside: ['workbench', 'hay'], offers: [['feather', 6, 'coin', 1], ['stick', 16, 'coin', 1], ['coin', 1, 'arrow', 10], ['coin', 3, 'bow', 1]] },
  gardener: { name: 'Gardener', color: 6, loot: 'farmer', inside: ['flowerbox', 'potfern'], offers: [['seeds', 12, 'coin', 1], ['coin', 1, 'potfern', 1], ['coin', 1, 'potbloom', 1], ['coin', 1, 'flowerbox', 1], ['coin', 1, 'ashsapling', 2]] },
  teamaster: { name: 'Tea master', color: 6, loot: 'cook', inside: ['pot', 'lowtable'], offers: [['honey', 2, 'coin', 1], ['coin', 1, 'honeycake', 2], ['coin', 2, 'brew', 1, 3], ['coin', 2, 'lowtable', 1], ['coin', 2, 'paperlantern', 1]] },
  silk: { name: 'Silk merchant', color: 5, loot: 'shepherd', inside: ['wool_red', 'wool_yellow'], offers: [['silk', 3, 'coin', 1], ['coin', 2, 'wool_red', 4], ['coin', 2, 'wool_yellow', 4], ['coin', 3, 'banner', 1], ['coin', 2, 'curtains', 1]] },
  spice: { name: 'Spice seller', color: 2, loot: 'cook', inside: ['barrel', 'amphora'], offers: [['sweetroot', 8, 'coin', 1], ['coin', 1, 'rootstew', 1], ['coin', 2, 'honeycake', 2], ['coin', 2, 'amphora', 1]] },
  glassblower: { name: 'Glassblower', color: 8, loot: 'cartographer', inside: ['forge', 'glass'], offers: [['sand', 16, 'coin', 1], ['coin', 1, 'glass', 6], ['coin', 2, 'vase', 1], ['coin', 2, 'jar', 4]] },
  lampmaker: { name: 'Lamp maker', color: 7, loot: 'cartographer', inside: ['paperlantern', 'workbench'], offers: [['coal', 8, 'coin', 1], ['coin', 1, 'lantern', 2], ['coin', 2, 'paperlantern', 1], ['coin', 2, 'stonelantern', 1], ['coin', 3, 'lamp', 1]] },
  quartermaster: { name: 'Quartermaster', color: 9, loot: 'fisher', inside: ['barrel', 'cannon'], offers: [['coal', 8, 'coin', 1], ['coin', 1, 'arrow', 8], ['coin', 4, 'cannon', 1], ['coin', 6, 'tmap', 1], ['coin', 2, 'firecharge', 2]] },
  scholar: { name: 'Scholar', color: 10, loot: 'cartographer', inside: ['bookshelf', 'bookshelf'], offers: [['shard', 2, 'coin', 1], ['coin', 2, 'book', 1, 11], ['coin', 3, 'compass', 1], ['coin', 2, 'book', 1, 8]] },
  // the deep realms' people (land 5: gen/realms.js), and any era's towns that list them
  miner: { name: 'Miner', color: 7, loot: 'smith', inside: ['rail', 'chest'], offers: [['coal', 12, 'coin', 1], ['copper', 6, 'coin', 1], ['coin', 3, 'pick:2', 1], ['coin', 1, 'torch', 12], ['coin', 2, 'rail', 12], ['coin', 4, 'minecart', 1]] },
  mushroomer: { name: 'Mushroom farmer', color: 5, loot: 'farmer', inside: ['glowcap', 'barrel'], offers: [['woodcap', 6, 'coin', 1], ['coin', 1, 'glowroot', 4], ['coin', 1, 'woodcapstew', 1], ['coin', 2, 'glowcap', 4], ['coin', 1, 'mushcap', 6]] },
  deeptrader: { name: 'Deep trader', color: 11, loot: 'cartographer', inside: ['barrel', 'chest'], offers: [['shard', 2, 'coin', 1], ['iron', 4, 'coin', 1], ['coin', 2, 'lantern', 2], ['coin', 3, 'crystal', 2], ['coin', 2, 'cavebrick', 12], ['coin', 2, 'ropeplank', 6], ['coin', 6, 'tmap', 1]] },
  // the classic trades, for eras that list them (their offers are villagers.js's own)
  farmer: { name: 'Farmer', classic: true, loot: 'farmer', inside: ['hay'] },
  smith: { name: 'Smith', classic: true, loot: 'smith', inside: ['forge'] },
  fisher: { name: 'Fisher', classic: true, loot: 'fisher', inside: ['barrel'] },
  shepherd: { name: 'Shepherd', classic: true, loot: 'shepherd', inside: ['wool_white'] },
  cartographer: { name: 'Cartographer', classic: true, loot: 'cartographer', inside: ['workbench'] },
  cook: { name: 'Cook', classic: true, loot: 'cook', inside: ['pot'] },
};
export const TRADE_KEYS = Object.keys(TRADES);
