// Frontier: the classic villages of Cragmoor's first worlds, and the default era: timber houses with thatch,
// a well and a bell in a little square, fields and pens at the edges. Light and homely; towns and cities of
// the frontier are bigger versions of the same, with an inn, a meeting hall and a market.
export default {
  key: 'frontier', name: 'Frontier', about: 'timber houses with thatch round a well and a bell, fields and pens',
  biomes: { prefer: ['meadow', 'forest', 'flowers', 'birch', 'moor'], avoid: [] },
  plan: 'organic',
  palette: { wall: 'ashplanks', post: 'ashlog', floor: 'ashplanks', roof: 'thatch', found: 'cobbles', road: 'path', plaza: 'path', plaza2: 'stonebrick', bridge: 'ashplanks' },
  variants: {
    desert: { wall: 'sandstone', post: 'sandstone', floor: 'sandstone', roof: 'stoneslab', flat: 'sandstone', found: 'sandstone', road: 'sandstone', plaza: 'sandstone' },
    snow: { wall: 'pineplanks', post: 'pinelog', floor: 'pineplanks', roof: 'pineplanks', found: 'stonebrick' },
    jungle: { wall: 'ashplanks', post: 'ashlog', roof: 'ashleaves' },
    coast: { wall: 'pineplanks', post: 'pinelog', roof: 'thatch' },
  },
  roofs: { gable: 5, hip: 1 }, walls: { plain: 4, timber: 1 }, window: 'glass',
  centre: { kind: 'square', name: 'Village square', feature: 'well' },
  civic: { village: [], town: ['tavern', 'hall', 'market'], city: ['tavern', 'hall', 'market', 'temple', 'park', 'tavern'] },
  trades: ['farmer', 'smith', 'cook', 'shepherd', 'cartographer', 'carpenter', 'baker', 'merchant'],
  homeTrades: ['farmer', 'shepherd', 'fisher', 'cook', 'cartographer', 'smith'],
  people: { colors: [0, 3, 4, 6, 7, 9, 11] },
  props: { any: ['barrel', 'woodpile', 'garden', 'line', 'hay', 'flowers', 'cart'], shop: ['barrel', 'crate'] },
  names: { a: ['Amber', 'Mossy', 'Hollow', 'Bramble', 'Windy', 'Quiet', 'Heather', 'Thistle', 'Willow', 'Fern', 'Oak', 'Barley'], b: ['vale', 'fen', 'glen', 'down', 'heath', 'ford', 'stead', 'wick', 'thorpe', 'brook', 'field', 'hollow'],
    people: ['Ada', 'Bram', 'Corin', 'Dell', 'Edda', 'Fen', 'Gil', 'Hesk', 'Ivo', 'Jory', 'Kell', 'Lune', 'Nell', 'Pip', 'Rue', 'Tam'] },
  ships: { style: 'sloop', len: 13, beam: 2, colors: [0, 3], name: 'the fishing sloop' },
  wear: 0.35,
  story: { places: { tavern: 'inn', hall: 'hall', market: 'market', temple: 'chapel' }, roles: { elder: { title: 'Village elder', at: 'square', color: 3 }, innkeeper: { title: 'Innkeeper', at: 'inn', color: 4 } } },
};
