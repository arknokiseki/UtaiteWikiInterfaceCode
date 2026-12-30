/** The tool's own part of the Choose step. The page registers the Codex components. */
export const fields = {
  props: { form: { type: Object, required: true }, api: { type: Object, default: null } },
  data: () => ({
    hows: [
      { value: 'replace', label: 'Change part of the title' },
      { value: 'pairs', label: 'Give every page its new title' },
    ],
  }),
  template: `
    <cdx-field>
      <template #label>What do you want to do?</template>
      <cdx-select v-model:selected="form.how" :menu-items="hows"></cdx-select>
    </cdx-field>
    <template v-if="form.how === 'replace'">
      <cdx-field>
        <template #label>Text to find in the title</template>
        <template #description>Exactly as written, capital letters included.</template>
        <cdx-text-input v-model="form.find"></cdx-text-input>
      </cdx-field>
      <cdx-field>
        <template #label>Replace it with</template>
        <cdx-text-input v-model="form.put"></cdx-text-input>
      </cdx-field>
    </template>
    <cdx-field v-else>
      <template #label>Old and new titles, one pair per line</template>
      <template #description>For example: Old title | New title</template>
      <cdx-text-area v-model="form.pairs" rows="10"></cdx-text-area>
    </cdx-field>
    <div>
      <cdx-checkbox v-model="form.talk">Move their talk pages too</cdx-checkbox>
      <cdx-checkbox v-model="form.subpages">Move their subpages too</cdx-checkbox>
      <cdx-checkbox v-if="api && api.can('suppressredirect')" v-model="form.redirect">Leave a redirect at the old title</cdx-checkbox>
    </div>`,
};
