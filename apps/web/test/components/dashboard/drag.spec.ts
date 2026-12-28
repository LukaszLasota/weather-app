import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useTileDrag } from '~/composables/useTileDrag'

// A board of one column, 100 px a tile and 10 px between them. A wide tile is
// 300 px high. happy-dom lays nothing out, so the boxes come from the order.
const HEIGHT: Record<string, number> = { a: 100, b: 100, c: 100, d: 100, W: 300 }

let keys = ref<string[]>([])
let edits = ref(0)
const drop = vi.fn()
const Board = defineComponent({
  setup(_, { expose }) {
    const board = ref<HTMLElement | null>(null)
    const drag = useTileDrag({
      board: () => board.value,
      keys: () => keys.value,
      layout: () => `${keys.value.join()}${edits.value}`,
      drop
    })
    const shown = () =>
      [...keys.value].sort((a, b) =>
        drag.places.value ? drag.places.value.get(a)! - drag.places.value.get(b)! : 0
      )
    expose({ shown, dragged: drag.dragged })
    return () =>
      h(
        'ul',
        { ref: board },
        keys.value.map((key) =>
          h('li', { key, 'data-tile': key }, [
            h('span', { onPointerdown: (event: PointerEvent) => drag.grab(event, key) })
          ])
        )
      )
  }
})

let wrapper: Awaited<ReturnType<typeof mountSuspended>>
const board = () => wrapper.vm as unknown as { shown: () => string[]; dragged: string | null }
const order = () => board().shown().join('')
let frames: FrameRequestCallback[]
let scrolled: number

async function open(tiles: string) {
  keys = ref([...tiles])
  edits = ref(0)
  wrapper = await mountSuspended(Board, { attachTo: document.body })
  for (const li of wrapper.element.querySelectorAll<HTMLElement>('li')) {
    li.getBoundingClientRect = () => {
      const before = board().shown().slice(0, board().shown().indexOf(li.dataset.tile!))
      const top = before.reduce((sum, key) => sum + HEIGHT[key]! + 10, -scrolled)
      return new DOMRect(0, top, 200, HEIGHT[li.dataset.tile!])
    }
  }
}
const handle = (key: string) => {
  const span = wrapper.element.querySelector<HTMLElement>(`[data-tile="${key}"] span`)!
  span.setPointerCapture = vi.fn()
  return span
}
const pointer = (type: string, y: number, more: PointerEventInit = {}) =>
  new PointerEvent(type, {
    clientX: 50,
    clientY: y,
    pointerId: 1,
    isPrimary: true,
    button: 0,
    bubbles: true,
    ...more
  })
/** Takes hold of a tile's handle at a height; the rest of the way goes through it. */
function take(key: string, y: number, more: PointerEventInit = {}) {
  const span = handle(key)
  span.dispatchEvent(pointer('pointerdown', y, more))
  const send = async (type: string, to: number, init?: PointerEventInit) => {
    span.dispatchEvent(pointer(type, to, init))
    await nextTick()
    await nextTick()
  }
  return { span, move: (to: number) => send('pointermove', to), send }
}

beforeEach(() => {
  drop.mockReset()
  frames = []
  scrolled = 0
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []))
  vi.stubGlobal('innerHeight', 1000)
  window.scrollBy = ((to: ScrollToOptions) => (scrolled += to.top!)) as typeof window.scrollBy
})
afterEach(() => {
  wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('dragging a tile', () => {
  it('shows the new order at once and keeps it only when let go', async () => {
    await open('abcd')
    const { span, move, send } = take('a', 90)
    expect(span.setPointerCapture).toHaveBeenCalledWith(1)
    await move(150)
    expect(board().dragged).toBe('a')
    expect(order()).toBe('bacd')
    await move(260)
    expect(order()).toBe('bcad')
    expect(drop).not.toHaveBeenCalled()
    await send('pointerup', 260)
    expect(drop).toHaveBeenCalledExactlyOnceWith('a', 2)
    expect(board().dragged).toBeNull()
  })

  it('takes a press and a trembling hand for no drag', async () => {
    await open('abcd')
    const { move, send } = take('a', 95)
    await move(98)
    expect(board().dragged).toBeNull()
    await send('pointerup', 98)
    expect(drop).not.toHaveBeenCalled()
  })

  it.each([{ button: 2 }, { isPrimary: false }])('starts with none of %j', async (more) => {
    await open('abcd')
    const { move } = take('a', 90, more)
    await move(250)
    expect(board().dragged).toBeNull()
  })

  it('changes once with a pointer that rests on a higher tile', async () => {
    await open('aWc')
    const { move } = take('a', 90)
    // On W, which is still under the pointer once the two have changed places.
    await move(120)
    expect(order()).toBe('Wac')
    await move(121)
    await move(119)
    expect(order()).toBe('Wac')
    // Over its own place and back on W: that is a wish to change again.
    await move(350)
    await move(200)
    expect(order()).toBe('aWc')
  })

  it('does nothing in the gaps', async () => {
    await open('abc')
    const { move } = take('a', 50)
    await move(105)
    expect(order()).toBe('abc')
  })

  it('does not scroll back when the first frame is from before the drag', async () => {
    vi.stubGlobal('innerHeight', 240)
    await open('abcd')
    const { move } = take('a', 90)
    await move(239)
    frames.splice(0).forEach((run) => run(performance.now() - 1000))
    expect(scrolled).toBe(0)
  })

  it('scrolls the page near its edge, and goes on changing places', async () => {
    vi.stubGlobal('innerHeight', 240)
    await open('abcd')
    const { move } = take('a', 90)
    await move(239)
    expect(order()).toBe('bcad')
    let now = performance.now()
    for (let i = 0; i < 40 && order() !== 'bcda'; i++) {
      now += 16
      frames.splice(0).forEach((run) => run(now))
      await nextTick()
      await nextTick()
    }
    expect(scrolled).toBeGreaterThan(50)
    expect(order()).toBe('bcda')
  })
})

describe('what ends a drag without a change', () => {
  const cases: [string, (drag: ReturnType<typeof take>) => unknown][] = [
    [
      'Escape',
      () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    ],
    ['pointercancel', ({ send }) => send('pointercancel', 150)],
    ['a lost capture', ({ send }) => send('lostpointercapture', 150)],
    [
      'a second finger',
      () => document.body.dispatchEvent(pointer('pointerdown', 5, { pointerId: 2 }))
    ],
    [
      'another width of the window',
      () => {
        vi.stubGlobal('innerWidth', window.innerWidth + 200)
        window.dispatchEvent(new Event('resize'))
      }
    ],
    [
      'a hidden tab',
      () => {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
        document.dispatchEvent(new Event('visibilitychange'))
        hidden.mockRestore()
      }
    ],
    ['a change from elsewhere', () => edits.value++],
    ['a tile removed elsewhere', () => (keys.value = ['a', 'c', 'd'])]
  ]
  it.each(cases)('%s', async (_, end) => {
    await open('abcd')
    const drag = take('a', 90)
    await drag.move(150)
    expect(order()).toBe('bacd')
    await end(drag)
    await nextTick()
    expect(board().dragged).toBeNull()
    expect(order()).toBe(keys.value.join(''))
    // Nothing more comes of that pointer, and the page scrolls no more.
    await drag.move(260)
    await drag.send('pointerup', 260)
    expect(drop).not.toHaveBeenCalled()
    expect(frames).toEqual([])
    // The next drag works.
    const next = take('a', 90)
    await next.move(keys.value.length === 4 ? 150 : 151)
    expect(board().dragged).toBe('a')
  })

  it('the board going away', async () => {
    await open('abcd')
    const { move } = take('a', 90)
    await move(150)
    expect(frames).not.toEqual([])
    wrapper.unmount()
    expect(frames).toEqual([])
    await move(260)
    expect(drop).not.toHaveBeenCalled()
  })

  it('a pointer that cannot be captured, which does not stop the next drag', async () => {
    await open('abcd')
    const span = handle('a')
    span.setPointerCapture = () => {
      throw new DOMException('gone', 'NotFoundError')
    }
    const { config } = wrapper.vm.$.appContext
    const { errorHandler } = config
    config.errorHandler = () => {}
    span.dispatchEvent(pointer('pointerdown', 90))
    config.errorHandler = errorHandler
    const { move } = take('a', 90)
    await move(150)
    expect(board().dragged).toBe('a')
  })

  it('only another height of the window ends nothing: a phone hides its address bar', async () => {
    await open('abcd')
    const { move } = take('a', 90)
    await move(150)
    vi.stubGlobal('innerHeight', 700)
    window.dispatchEvent(new Event('resize'))
    expect(board().dragged).toBe('a')
  })
})
