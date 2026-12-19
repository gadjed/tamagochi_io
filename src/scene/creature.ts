// Модель тваринки будь-якого виду: звірятко з шерстю чи птах — з однаковим набором методів
import { isBird, type Species } from '../config'
import type { Look } from '../look'
import type { Sex } from '../state'
import { BirdModel } from './birdModel'
import { PetModel } from './petModel'

export type Creature = PetModel | BirdModel

export function makeCreature(species: Species, look: Look, sex?: Sex): Creature {
  return isBird(species) ? new BirdModel(look, sex) : new PetModel(species, look)
}
