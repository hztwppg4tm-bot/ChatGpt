export const CONTENT = {
  cosmetics: {
    skins: [
      {
        id: 'default-ranger',
        name: 'Default Ranger',
        bodyColor: '#f0c55b',
        accentColor: '#2d1b0a',
        outlineColor: '#fff2bf',
        unlocked: true,
      },
    ],
    pickaxes: [
      {
        id: 'starter-hatchet',
        name: 'Starter Hatchet',
        handleColor: '#7a4b23',
        headColor: '#d8e2f0',
        unlocked: true,
      },
    ],
  },
  buildingPieces: [
    {
      id: 'wood-wall',
      name: 'Wood Wall',
      width: 72,
      height: 40,
      health: 160,
      cost: 1,
      fill: '#8f5a2a',
      stroke: '#2f1708',
    },
    {
      id: 'wood-box',
      name: 'Wood Box',
      width: 96,
      height: 96,
      health: 260,
      cost: 2,
      fill: '#6e4725',
      stroke: '#2f1708',
    },
  ],
  worldStructures: [
    { id: 'lodge', x: 280, y: 260, width: 240, height: 180, fill: '#7f5030', roof: '#b87448', label: 'Lodge' },
    { id: 'market', x: 1480, y: 340, width: 220, height: 160, fill: '#6b8b53', roof: '#9fca7f', label: 'Market' },
    { id: 'factory', x: 820, y: 1380, width: 280, height: 220, fill: '#6a6f80', roof: '#8d96aa', label: 'Factory' },
    { id: 'cabins', x: 1580, y: 1460, width: 260, height: 200, fill: '#8d6d49', roof: '#c29565', label: 'Cabins' },
  ],
  pickups: {
    ammo: { color: '#ffd166', amount: 12, label: 'Ammo' },
    shield: { color: '#67e8f9', amount: 25, label: 'Shield' },
    medkit: { color: '#fb7185', amount: 28, label: 'Medkit' },
    wood: { color: '#b6e45f', amount: 1, label: 'Wood' },
  },
  rules: {
    worldWidth: 2400,
    worldHeight: 2400,
    maxPlayers: 24,
    startingAmmo: 30,
    startingWood: 4,
    startingHealth: 100,
    startingShield: 0,
  },
};

export function getDefaultSkin() {
  return CONTENT.cosmetics.skins[0];
}

export function getDefaultPickaxe() {
  return CONTENT.cosmetics.pickaxes[0];
}

export function getBuildingById(id) {
  return CONTENT.buildingPieces.find((piece) => piece.id === id) ?? CONTENT.buildingPieces[0];
}
