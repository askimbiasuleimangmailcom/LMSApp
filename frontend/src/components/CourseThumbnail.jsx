import { useState } from 'react'

function CourseThumbnail({
  thumbnail,
  orientation = 'auto',
  alt = '',
  onLoad,
  onError,
}) {
  const [detectedLayout, setDetectedLayout] = useState('landscape')
  const layout = orientation === 'portrait' || orientation === 'landscape'
    ? orientation
    : detectedLayout

  const handleLoad = (event) => {
    if (orientation === 'auto') {
      const { naturalWidth, naturalHeight } = event.currentTarget
      setDetectedLayout(naturalHeight > naturalWidth ? 'portrait' : 'landscape')
    }
    onLoad?.(event)
  }

  return (
    <div className={`course-thumbnail-frame course-thumbnail-frame--${layout}`}>
      <img
        className="course-thumbnail-image"
        src={thumbnail}
        alt={alt}
        onLoad={handleLoad}
        onError={onError}
      />
    </div>
  )
}

export default CourseThumbnail
