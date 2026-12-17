import DOMPurify from 'dompurify'

const allowedTags = [
  'a', 'blockquote', 'br', 'code', 'em', 'h1', 'h2', 'h3', 'li', 'mark',
  'ol', 'p', 'pre', 's', 'span', 'strong', 'u', 'ul',
]

function RichTextContent({ content, className = '' }) {
  const safeHtml = DOMPurify.sanitize(content || '', {
    ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: ['href', 'rel', 'target', 'style'],
  })

  return (
    <div
      className={`rich-text-content ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  )
}

export default RichTextContent
