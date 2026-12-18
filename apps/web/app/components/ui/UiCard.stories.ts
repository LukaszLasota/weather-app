import type { Meta, StoryObj } from '@storybook/vue3-vite'
import UiCard from './UiCard.vue'

const meta = {
  title: 'Ui/UiCard',
  component: UiCard,
  args: { headingLevel: 2 },
  argTypes: { headingLevel: { control: 'inline-radio', options: [2, 3, 4] } },
  render: (args) => ({
    components: { UiCard },
    setup: () => ({ args }),
    template: `<UiCard v-bind="args" style="max-width: 24rem">
      <template #title>Kraków</template>
      <p>Light snow, 1.4 °C. Feels like −2.1 °C.</p>
    </UiCard>`
  })
} satisfies Meta<typeof UiCard>

export default meta
type Story = StoryObj<typeof meta>

export const WithTitle: Story = {}
export const SubsectionHeading: Story = { args: { headingLevel: 3 } }
export const DeepHeading: Story = { args: { headingLevel: 4 } }
export const WithoutTitle: Story = {
  render: (args) => ({
    components: { UiCard },
    setup: () => ({ args }),
    template:
      '<UiCard v-bind="args" style="max-width: 24rem"><p>No heading: a plain panel.</p></UiCard>'
  })
}
