import { describe, expect, it } from 'vitest'
import { itemInShop, shopSections } from './config'

describe('фільтр магазину', () => {
  it('без фільтра — усі секції', () => {
    expect(shopSections(null)).toEqual({ pets: true, cats: true, cages: true, equip: true, food: true, vet: true })
  })

  it('фільтр «котики» — лише секція котиків', () => {
    expect(shopSections('cat')).toEqual({ pets: false, cats: true, cages: false, equip: false, food: false, vet: true })
  })

  it('фільтр виду — усі секції, крім котиків', () => {
    expect(shopSections('hamster')).toEqual({ pets: true, cats: false, cages: true, equip: true, food: true, vet: true })
  })

  it('предмети клітки: без фільтра — усе; «котики» — нічого; вид — лише те, що йому цікаве', () => {
    // колесо — для хом'яків і шиншил, не для свинок
    expect(itemInShop('wheel', null)).toBe(true)
    expect(itemInShop('wheel', 'cat')).toBe(false)
    expect(itemInShop('wheel', 'hamster')).toBe(true)
    expect(itemInShop('wheel', 'guinea')).toBe(false)
    // гризак — універсальний: цікавить всіх
    expect(itemInShop('chew', 'guinea')).toBe(true)
    expect(itemInShop('chew', 'rabbit')).toBe(true)
  })
})