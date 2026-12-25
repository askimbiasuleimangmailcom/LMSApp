import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import {
  FontFamily,
  FontSize,
  LineHeight,
  TextStyle,
} from '@tiptap/extension-text-style'
import Underline from '@tiptap/extension-underline'
import ParagraphSpacing from './ParagraphSpacing.js'
import { notifyUser, promptAction } from '../services/actionFeedback.js'

const escapeHtml = (value) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const toEditorContent = (value) => {
  if (!value) return '<p></p>'
  if (/<\/?[a-z][\s\S]*>/i.test(value)) return value
  return value
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`)
    .join('')
}

function ToolbarButton({ editor, command, active, label, children }) {
  return (
    <button
      className={`rich-text-tool${active ? ' is-active' : ''}`}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={Boolean(active)}
      disabled={!editor}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => command(editor)}
    >
      {children}
    </button>
  )
}

function RichTextEditorImpl({
  name,
  label,
  value,
  defaultValue = '',
  onChange,
  maxLength,
  required = false,
}) {
  const [content, setContent] = useState(toEditorContent(value ?? defaultValue))
  const changeHandler = useRef(onChange)
  useEffect(() => {
    changeHandler.current = onChange
  }, [onChange])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: false,
        underline: false,
      }),
      Underline,
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      LineHeight.configure({ types: ['textStyle', 'paragraph', 'heading'] }),
      Highlight.configure({ multicolor: true }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      ParagraphSpacing,
    ],
    content: toEditorContent(value ?? defaultValue),
    onUpdate: ({ editor: currentEditor }) => {
      const html = currentEditor.getHTML()
      setContent(html)
      changeHandler.current?.(html)
    },
    editorProps: {
      attributes: {
        class: 'rich-text-surface',
        'aria-label': label,
        ...(required ? { 'aria-required': 'true' } : {}),
      },
    },
  })

  useEffect(() => {
    if (!editor || !name) return undefined
    const form = editor.view.dom.closest('form')
    if (!form) return undefined
    const resetEditor = () => {
      window.setTimeout(() => {
        const nextContent = toEditorContent(defaultValue)
        editor.commands.setContent(nextContent, { emitUpdate: false })
        setContent(editor.getHTML())
      }, 0)
    }
    form.addEventListener('reset', resetEditor)
    return () => form.removeEventListener('reset', resetEditor)
  }, [defaultValue, editor, name])

  const applyLink = async () => {
    if (!editor) return
    const currentHref = editor.getAttributes('link').href || ''
    const href = await promptAction('Enter a link URL (https:// or mailto:)', currentHref)
    if (href === null) return
    if (!href.trim()) {
      editor.chain().focus().unsetLink().run()
      return
    }
    if (!/^(https?:\/\/|mailto:)/i.test(href.trim())) {
      notifyUser('Use a valid https:// or mailto: link.', 'error')
      return
    }
    editor.chain().focus().setLink({ href: href.trim() }).run()
  }

  const plainTextLength = editor?.getText().length || 0
  const activeFontFamily = editor?.getAttributes('textStyle').fontFamily || ''
  const activeFontSize = editor?.getAttributes('textStyle').fontSize || ''
  const activeLineHeight = editor?.getAttributes('textStyle').lineHeight
    || editor?.getAttributes('paragraph').lineHeight
    || editor?.getAttributes('heading').lineHeight
    || ''
  const activeParagraphSpacing = editor?.getAttributes('paragraph').paragraphSpacing
    || editor?.getAttributes('heading').paragraphSpacing
    || 'default'

  return (
    <div className="rich-text-editor">
      {label && <span className="rich-text-label">{label}</span>}
      {name && <input type="hidden" name={name} value={content} />}
      <div className="rich-text-toolbar" role="toolbar" aria-label={`${label || 'Text'} formatting`}>
        <select
          className="select rich-text-select"
          aria-label="Text style"
          value={editor?.isActive('heading', { level: 1 }) ? 'h1'
            : editor?.isActive('heading', { level: 2 }) ? 'h2'
              : editor?.isActive('heading', { level: 3 }) ? 'h3' : 'paragraph'}
          onMouseDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            if (event.target.value === 'paragraph') editor?.chain().focus().setParagraph().run()
            else editor?.chain().focus().toggleHeading({ level: Number(event.target.value.slice(1)) }).run()
          }}
        >
          <option value="paragraph">Paragraph</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
        </select>
        <select
          className="select rich-text-select rich-text-font-select"
          aria-label="Font family"
          value={activeFontFamily}
          onMouseDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            if (event.target.value) editor?.chain().focus().setFontFamily(event.target.value).run()
            else editor?.chain().focus().unsetFontFamily().run()
          }}
        >
          <option value="">Font</option>
          <option value="Arial, sans-serif">Arial</option>
          <option value="Georgia, serif">Georgia</option>
          <option value="Times New Roman, serif">Times New Roman</option>
          <option value="Verdana, sans-serif">Verdana</option>
          <option value="Courier New, monospace">Courier New</option>
        </select>
        <select
          className="select rich-text-select rich-text-size-select"
          aria-label="Font size"
          value={activeFontSize}
          onMouseDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            if (event.target.value) editor?.chain().focus().setFontSize(event.target.value).run()
            else editor?.chain().focus().unsetFontSize().run()
          }}
        >
          <option value="">Size</option>
          {['12', '14', '16', '18', '24', '32'].map((size) => (
            <option value={`${size}px`} key={size}>{size}px</option>
          ))}
        </select>
        <select
          className="select rich-text-select rich-text-spacing-select"
          aria-label="Line spacing"
          value={activeLineHeight}
          onMouseDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            if (event.target.value) editor?.chain().focus().setLineHeight(event.target.value).run()
            else editor?.chain().focus().unsetLineHeight().run()
          }}
        >
          <option value="">Line spacing</option>
          {['1', '1.15', '1.25', '1.5', '1.75', '2'].map((spacing) => (
            <option value={spacing} key={spacing}>{spacing}</option>
          ))}
        </select>
        <select
          className="select rich-text-select rich-text-spacing-select"
          aria-label="Paragraph spacing"
          value={activeParagraphSpacing}
          onMouseDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            const spacing = event.target.value === 'default' ? null : event.target.value
            editor?.chain().focus()
              .updateAttributes('paragraph', { paragraphSpacing: spacing })
              .updateAttributes('heading', { paragraphSpacing: spacing })
              .run()
          }}
        >
          <option value="default">Paragraph spacing</option>
          {['0', '4', '8', '12', '16', '24', '32'].map((spacing) => (
            <option value={`${spacing}px`} key={spacing}>{spacing}px after</option>
          ))}
        </select>
        <ToolbarButton editor={editor} label="Bold" active={editor?.isActive('bold')} command={(item) => item.chain().focus().toggleBold().run()}>B</ToolbarButton>
        <ToolbarButton editor={editor} label="Italic" active={editor?.isActive('italic')} command={(item) => item.chain().focus().toggleItalic().run()}><em>I</em></ToolbarButton>
        <ToolbarButton editor={editor} label="Underline" active={editor?.isActive('underline')} command={(item) => item.chain().focus().toggleUnderline().run()}><u>U</u></ToolbarButton>
        <ToolbarButton editor={editor} label="Strikethrough" active={editor?.isActive('strike')} command={(item) => item.chain().focus().toggleStrike().run()}><s>S</s></ToolbarButton>
        <label className="rich-text-color" title="Text color">
          <span aria-hidden="true">A</span>
          <input
            type="color"
            aria-label="Text color"
            onChange={(event) => editor?.chain().focus().setColor(event.target.value).run()}
          />
        </label>
        <label className="rich-text-color rich-text-highlight" title="Highlight color">
          <span aria-hidden="true">▰</span>
          <input
            type="color"
            aria-label="Highlight color"
            defaultValue="#fff176"
            onChange={(event) => editor?.chain().focus().toggleHighlight({ color: event.target.value }).run()}
          />
        </label>
        <ToolbarButton editor={editor} label="Bulleted list" active={editor?.isActive('bulletList')} command={(item) => item.chain().focus().toggleBulletList().run()}>• List</ToolbarButton>
        <ToolbarButton editor={editor} label="Numbered list" active={editor?.isActive('orderedList')} command={(item) => item.chain().focus().toggleOrderedList().run()}>1. List</ToolbarButton>
        <ToolbarButton editor={editor} label="Align left" active={editor?.isActive({ textAlign: 'left' })} command={(item) => item.chain().focus().setTextAlign('left').run()}>≡</ToolbarButton>
        <ToolbarButton editor={editor} label="Center align" active={editor?.isActive({ textAlign: 'center' })} command={(item) => item.chain().focus().setTextAlign('center').run()}>≡</ToolbarButton>
        <ToolbarButton editor={editor} label="Align right" active={editor?.isActive({ textAlign: 'right' })} command={(item) => item.chain().focus().setTextAlign('right').run()}>≡</ToolbarButton>
        <ToolbarButton editor={editor} label="Add link" active={editor?.isActive('link')} command={applyLink}>Link</ToolbarButton>
        <ToolbarButton editor={editor} label="Block quote" active={editor?.isActive('blockquote')} command={(item) => item.chain().focus().toggleBlockquote().run()}>Quote</ToolbarButton>
        <ToolbarButton editor={editor} label="Undo" command={(item) => item.chain().focus().undo().run()}>↶</ToolbarButton>
        <ToolbarButton editor={editor} label="Redo" command={(item) => item.chain().focus().redo().run()}>↷</ToolbarButton>
        <ToolbarButton editor={editor} label="Clear formatting" command={(item) => item.chain().focus().unsetAllMarks().clearNodes().run()}>Clear</ToolbarButton>
      </div>
      <EditorContent editor={editor} />
      {maxLength && (
        <small className={`rich-text-count${plainTextLength > maxLength ? ' is-over-limit' : ''}`}>
          {plainTextLength} / {maxLength} characters
        </small>
      )}
    </div>
  )
}

export default RichTextEditorImpl
