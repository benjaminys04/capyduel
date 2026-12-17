// Shared art constants (SPEC.md section 7). Presentation only: nothing here affects the simulation.
// Storybook attempt: every original key is kept; the fighter palettes gain a few extra tones
// (a light, a shadow and an outline shade per material) for the painted look.
export const STYLE = {
  outline: 3, // wu at scale 1, round joins and caps
  flash: '#FFF6E0',
  font: '"Fredoka", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif',
  palette: {
    fur: {
      base: '#B98455', light: '#DDAF7C', shadow: '#8A5A36', outline: '#5E3A22', nose: '#5B3A29', earInner: '#E6A6A0', eye: '#2E1E16',
      back: '#9F6D44', cream: '#FFF0CB', belly: '#E6C08F', rim: '#F7D29A', far: '#93623D', toe: '#4E2F1F', lid: '#A7734A', blush: '#EC9179', tongue: '#EE8F95',
    },
    knight: {
      steel: '#C9D3DC', steelLight: '#EEF3F7', steelShadow: '#8E9BA8', red: '#D8473D', cream: '#F3E7C9', gold: '#E9B84A',
      bladeLine: '#455569', steelLine: '#66717E', redLight: '#EF7560', redDark: '#A9362F', redLine: '#8B2A27', creamShade: '#DBC79F', creamLine: '#B0976A',
      goldLight: '#FAE098', goldLine: '#A7761D', grip: '#7A4A2B', gripLine: '#51301B',
    },
    barbarian: {
      coal: '#BA3A1C', ember: '#FF792E', flame: '#FFD450', spark: '#FFFBC6',
      leather: '#5E3021', bone: '#F1E3C6', pelt: '#AF9386', peltShadow: '#75554C', paint: '#1AABA1', iron: '#7C8794',
      leatherLight: '#994B2A', leatherLine: '#40211B', boneShade: '#D2BE97', boneLine: '#A48E68', hornLine: '#8C7650', peltLight: '#D9BCA1', peltLine: '#5C4038',
      paintLight: '#79D2C9', paintLine: '#177773', ironLight: '#B3BDC6', ironDark: '#545E6A', ironLine: '#343D4C', wood: '#9C6C40', woodLine: '#5D3B20', cord: '#5A3A22',
    },
    pool: { deep: '#287F91', foam: '#E5FFFF' },
    arena: { grass: '#8CCB5E', grassLight: '#A6DB74', grassDark: '#6FB04A', wood: '#B7814A', woodDark: '#8C5A2F', water: '#5EC2D6', waterLight: '#8FDCE8', sand: '#E9D29A', meadow: '#7FBF5A' },
    ui: { panel: '#FFF6E3', ink: '#5A3A22', accent: '#F08A3C', good: '#6CC24A', warn: '#F2B33D', bad: '#E5533D' },
    damage: { big: '#FF6B4A', mid: '#FFB23E', small: '#FFE27A' },
    armor: { fill: '#C9D3DC', light: '#EEF3F7', empty: '#66717E' }, // the armor bar: steel, its shine, and the part that is used up
  },
  // Animation lengths in seconds, shared by the art and the client (SPEC.md section 7.5).
  anim: { walkCycleDistance: 56, defeatTime: 0.9, dummyWobbleTime: 0.5, dummyBreakTime: 0.45, dummySpawnTime: 0.35 },
};
