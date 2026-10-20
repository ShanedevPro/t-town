import { styleBCharacters, type CharacterDefinition } from './styleBCharacters';
import { governanceNpcDescriptions } from './governanceNpcs';
import { residentCharacters } from './residentCharacters';
import { guestCharacters } from './guestCharacters';

export const Descriptions = governanceNpcDescriptions;
export const characters: CharacterDefinition[] = [
  ...styleBCharacters,
  ...residentCharacters,
  ...guestCharacters,
];

// Characters move at 0.75 tiles per second.
export const movementSpeed = 0.75;
