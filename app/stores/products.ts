import { acceptHMRUpdate, defineStore } from 'pinia'
import { ref } from 'vue'
import type {
  Coffee,
  CoffeeCommerceFields,
  CoffeeLocalizedContent,
  CoffeeTextFields,
  CreateCoffeeInput,
} from '~/types/product'
import {
  apiDeleteCoffee,
  apiDeleteCoffeeImage,
  apiGetCoffee,
  apiGetCoffees,
  apiPatchCoffee,
  apiPostCoffee,
} from '~/api/coffees'
import { apiPostUpload } from '~/api/uploads'
import { assertGuestCanEdit, GUEST_EDIT_DENIED_MESSAGE } from '~/composables/useCanEdit'
import { useAuthStore } from '~/stores/auth'
import { CMS_PAGE_SIZE } from '~/utils/pagination'

export const useProductsStore = defineStore('products', () => {
  const items = ref<Coffee[]>([])
  const current = ref<Coffee | null>(null)
  const total = ref(0)
  const hasMore = ref(false)
  const loading = ref(false)
  const loadingMore = ref(false)
  const initialized = ref(false)
  const saving = ref(false)
  const uploadingImage = ref(false)
  const imageSaving = ref(false)
  const deleting = ref<string | null>(null)
  const error = ref<string | null>(null)

  function authHeaders() {
    const auth = useAuthStore()
    return { Authorization: `Bearer ${auth.token}` }
  }

  async function fetchProducts(options?: { append?: boolean }) {
    const append = options?.append ?? false

    if (append) {
      loadingMore.value = true
    } else {
      loading.value = true
    }

    error.value = null

    try {
      const response = await apiGetCoffees(
        {
          limit: CMS_PAGE_SIZE,
          offset: append ? items.value.length : 0,
        },
        { headers: authHeaders() },
      )

      if (!response.success || !response.data) {
        throw new Error(response.message || 'Не удалось загрузить товары')
      }

      items.value = append ? [...items.value, ...response.data.items] : response.data.items
      total.value = response.data.total
      hasMore.value = response.data.hasMore
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Не удалось загрузить товары'
      if (!append) {
        items.value = []
      }
    } finally {
      if (append) {
        loadingMore.value = false
      } else {
        loading.value = false
        initialized.value = true
      }
    }
  }

  async function loadMoreProducts() {
    if (!hasMore.value || loading.value || loadingMore.value) return
    await fetchProducts({ append: true })
  }

  async function fetchProduct(slug: string) {
    loading.value = true
    error.value = null

    try {
      const response = await apiGetCoffee(slug, {
        headers: authHeaders(),
      })

      if (!response.success || !response.data) {
        throw new Error(response.message || 'Товар не найден')
      }

      current.value = response.data
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Товар не найден'
      current.value = null
    } finally {
      loading.value = false
    }
  }

  function coffeeToFields(coffee: Coffee): CoffeeTextFields {
    return {
      name: coffee.name,
      country: coffee.country,
      region: coffee.region,
      variety: coffee.variety,
      process: coffee.process,
      altitude: coffee.altitude,
      description: coffee.description,
      story: coffee.story,
      flavorNotes: [...coffee.flavorNotes],
    }
  }

  function translationToFields(
    translation: CoffeeLocalizedContent | undefined,
    fallback: Coffee,
  ): CoffeeTextFields {
    if (!translation) {
      return {
        name: fallback.name,
        country: '',
        region: '',
        variety: fallback.variety,
        process: '',
        altitude: '',
        description: '',
        story: '',
        flavorNotes: [''],
      }
    }

    return {
      name: translation.name || fallback.name,
      country: translation.country,
      region: translation.region,
      variety: translation.variety || fallback.variety,
      process: translation.process,
      altitude: translation.altitude || '',
      description: translation.description,
      story: translation.story,
      flavorNotes: translation.flavorNotes.length ? [...translation.flavorNotes] : [''],
    }
  }

  async function uploadImage(
    file: File,
    options: { slug: string; kind: 'main' | 'gallery' },
  ): Promise<string> {
    if (!assertGuestCanEdit()) {
      throw new Error(GUEST_EDIT_DENIED_MESSAGE)
    }

    uploadingImage.value = true
    error.value = null

    try {
      const formData = new FormData()
      formData.append('slug', options.slug)
      formData.append('kind', options.kind)
      formData.append('file', file)

      const response = await apiPostUpload(formData, {
        headers: authHeaders(),
      })

      if (!response.success || !response.data?.url) {
        throw new Error(response.message || 'Не удалось загрузить изображение')
      }

      return response.data.url
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Не удалось загрузить изображение'
      throw err
    } finally {
      uploadingImage.value = false
    }
  }

  async function saveProductImage(slug: string, imagePath: string, options?: { silent?: boolean }) {
    if (!assertGuestCanEdit()) {
      throw new Error(GUEST_EDIT_DENIED_MESSAGE)
    }

    imageSaving.value = true
    error.value = null

    const image = imagePath.trim()

    if (!image) {
      imageSaving.value = false
      throw new Error('Загрузите изображение')
    }

    try {
      const response = await apiPatchCoffee(
        slug,
        {
          image,
          gallery: [image],
        },
        { headers: authHeaders() },
      )

      if (!response.success || !response.data) {
        throw new Error(response.message || 'Не удалось сохранить изображение')
      }

      current.value = response.data
      const index = items.value.findIndex((item) => item.slug === slug)
      if (index !== -1) {
        items.value[index] = response.data
      }

      if (!options?.silent) {
        useToast().success('Изображение сохранено')
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Не удалось сохранить изображение'
      throw err
    } finally {
      imageSaving.value = false
    }
  }

  async function removeProductImage(slug: string, options?: { silent?: boolean }) {
    if (!assertGuestCanEdit()) {
      throw new Error(GUEST_EDIT_DENIED_MESSAGE)
    }

    imageSaving.value = true
    error.value = null

    try {
      const response = await apiDeleteCoffeeImage(slug, {
        headers: authHeaders(),
      })

      if (!response.success || !response.data) {
        throw new Error(response.message || 'Не удалось удалить изображение')
      }

      current.value = response.data
      const index = items.value.findIndex((item) => item.slug === slug)
      if (index !== -1) {
        items.value[index] = response.data
      }

      if (!options?.silent) {
        useToast().success('Изображение удалено')
      }

      return response.data
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Не удалось удалить изображение'
      throw err
    } finally {
      imageSaving.value = false
    }
  }

  async function saveProduct(
    slug: string,
    locale: 'ru' | 'en',
    fields: CoffeeTextFields,
    commerce: CoffeeCommerceFields,
  ) {
    if (!assertGuestCanEdit()) {
      throw new Error(GUEST_EDIT_DENIED_MESSAGE)
    }

    saving.value = true
    error.value = null

    try {
      const flavorNotes = fields.flavorNotes.map((note) => note.trim()).filter(Boolean)

      if (!flavorNotes.length) {
        throw new Error('Добавьте хотя бы одну ноту вкуса')
      }

      const textPayload = {
        name: fields.name,
        country: fields.country,
        region: fields.region,
        variety: fields.variety,
        process: fields.process,
        altitude: fields.altitude,
        description: fields.description,
        story: fields.story,
        flavorNotes,
      }

      const localizedBody =
        locale === 'ru'
          ? textPayload
          : {
              translations: {
                en: textPayload,
              },
            }

      const body = {
        ...localizedBody,
        price: commerce.price,
        stock: commerce.stock,
        weights: commerce.weights,
      }

      const response = await apiPatchCoffee(slug, body, {
        headers: authHeaders(),
      })

      if (!response.success || !response.data) {
        throw new Error(response.message || 'Не удалось сохранить товар')
      }

      current.value = response.data
      const index = items.value.findIndex((item) => item.slug === slug)
      if (index !== -1) {
        items.value[index] = response.data
      }

      useToast().success('Товар сохранён')
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Не удалось сохранить'
      throw err
    } finally {
      saving.value = false
    }
  }

  async function createProduct(input: CreateCoffeeInput) {
    if (!assertGuestCanEdit()) {
      throw new Error(GUEST_EDIT_DENIED_MESSAGE)
    }

    saving.value = true
    error.value = null

    try {
      const flavorNotes = input.flavorNotes.map((note) => note.trim()).filter(Boolean)

      if (!flavorNotes.length) {
        throw new Error('Добавьте хотя бы одну ноту вкуса')
      }

      const slug = input.slug.trim().toLowerCase()
      const image = input.image.trim() || `/images/${slug}.jpg`
      const gallery = input.gallery?.length ? input.gallery : [image]

      const response = await apiPostCoffee(
        {
          ...input,
          slug,
          flavorNotes,
          image,
          gallery,
        },
        { headers: authHeaders() },
      )

      if (!response.success || !response.data) {
        throw new Error(response.message || 'Не удалось создать товар')
      }

      items.value = [...items.value, response.data]
      total.value += 1
      useToast().success('Товар создан')
      return response.data
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Не удалось создать товар'
      throw err
    } finally {
      saving.value = false
    }
  }

  async function deleteProduct(slug: string) {
    if (!assertGuestCanEdit()) {
      throw new Error(GUEST_EDIT_DENIED_MESSAGE)
    }

    deleting.value = slug
    error.value = null

    try {
      const response = await apiDeleteCoffee(slug, {
        headers: authHeaders(),
      })

      if (!response.success) {
        throw new Error(response.message || 'Не удалось удалить товар')
      }

      items.value = items.value.filter((item) => item.slug !== slug)
      total.value = Math.max(0, total.value - 1)

      if (current.value?.slug === slug) {
        current.value = null
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Не удалось удалить товар'
      throw err
    } finally {
      deleting.value = null
    }
  }

  return {
    items,
    current,
    total,
    hasMore,
    loading,
    loadingMore,
    initialized,
    saving,
    uploadingImage,
    imageSaving,
    deleting,
    error,
    authHeaders,
    fetchProducts,
    loadMoreProducts,
    fetchProduct,
    coffeeToFields,
    translationToFields,
    uploadImage,
    saveProductImage,
    removeProductImage,
    saveProduct,
    createProduct,
    deleteProduct,
  }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useProductsStore, import.meta.hot))
}
