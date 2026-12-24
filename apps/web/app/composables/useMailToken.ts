import { onMounted, ref } from 'vue'

/**
 * The token of a link from a mail. It is taken out of the address at once, so
 * that it stays neither in the history nor in a copied address.
 */
export function useMailToken() {
  const route = useRoute()
  const router = useRouter()
  const token = ref<string | null>(null)

  function read(hash: string) {
    const found = new URLSearchParams(hash.slice(1)).get('token')
    if (!found) return
    token.value = found
    void router.replace({ path: route.path, query: route.query })
  }
  onMounted(() => read(route.hash))
  // A second link opened in the same tab changes only this part.
  watch(() => route.hash, read)

  return token
}
