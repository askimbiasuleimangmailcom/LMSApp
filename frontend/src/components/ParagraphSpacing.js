import { Extension } from '@tiptap/core'

const allowedSpacing = new Set(['0px', '4px', '8px', '12px', '16px', '24px', '32px'])

const ParagraphSpacing = Extension.create({
  name: 'paragraphSpacing',

  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        paragraphSpacing: {
          default: null,
          parseHTML: (element) => {
            const value = element.style.marginBottom
            return allowedSpacing.has(value) ? value : null
          },
          renderHTML: (attributes) => (
            allowedSpacing.has(attributes.paragraphSpacing)
              ? { style: `margin-bottom: ${attributes.paragraphSpacing}` }
              : {}
          ),
        },
      },
    }]
  },
})

export default ParagraphSpacing
