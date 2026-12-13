import type { CategoryColor } from "../constants/categoryColors"

/** Slug de categoría (editable desde backoffice / seed). */
export type CategoryId = string

export interface Category {
  id: CategoryId
  label: string
  color: CategoryColor
}

export interface Dish {
  id: number
  name: string
  price: number
  /** Slug de su categoría; vacío si el plato está sin categoría. */
  category: CategoryId | ""
  imageUrl: string
  isAvailable: boolean
}
