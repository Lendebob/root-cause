import { Fragment, type ReactNode } from 'react';

/**
 * Renders text with **bold** markers, as produced by the feedback templates and packs.
 * `parts` fills {name} tokens with elements, for translated sentences that contain UI symbols.
 */
export function RichText({ text, parts }: { text: string; parts?: Record<string, ReactNode> }) {
  const pieces = text.split(/(\*\*.+?\*\*|\{\w+\})/g);
  return (
    <>
      {pieces.map((piece, i) => {
        if (piece.startsWith('**') && piece.endsWith('**') && piece.length > 4) return <strong key={i}>{piece.slice(2, -2)}</strong>;
        const token = /^\{(\w+)\}$/.exec(piece);
        if (token && parts && token[1] in parts) return <Fragment key={i}>{parts[token[1]]}</Fragment>;
        return <Fragment key={i}>{piece}</Fragment>;
      })}
    </>
  );
}
