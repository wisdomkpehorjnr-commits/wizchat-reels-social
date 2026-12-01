
import { useState } from 'react';

interface ReadMoreTextProps {
  text: string;
  maxLength?: number;
  className?: string;
}

const ReadMoreText = ({
  text,
  maxLength = 750,
  className = '',
}: ReadMoreTextProps) => {
  const [expanded, setExpanded] = useState(false);

  if (!text) return null;

  const needsTruncation = text.length > maxLength;

  const descriptionClassName = `${className} !text-base !font-medium !leading-relaxed`;

  if (!needsTruncation) {
    return (
      <p className={`whitespace-pre-wrap ${descriptionClassName}`}>
        {text}
      </p>
    );
  }

  return (
    <div>
      <p className={`whitespace-pre-wrap ${descriptionClassName}`}>
        {expanded ? text : `${text.slice(0, maxLength)}...`}
      </p>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setExpanded(!expanded);
        }}
        className="text-primary text-base font-extrabold mt-1 hover:underline transition-colors"
      >
        {expanded ? 'Show less' : 'Read more'}
      </button>
    </div>
  );
};

export default ReadMoreText;
