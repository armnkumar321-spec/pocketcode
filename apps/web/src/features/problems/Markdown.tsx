import ReactMarkdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import { renderInlineMath } from './texLite';

/**
 * Problem statements are Markdown rendered through rehype-sanitize (Blueprint §16: no raw HTML,
 * no dangerouslySetInnerHTML). Inline `$...$` math becomes readable text first.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-relaxed [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.92em] [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc">
      <ReactMarkdown rehypePlugins={[rehypeSanitize]} skipHtml>
        {renderInlineMath(children)}
      </ReactMarkdown>
    </div>
  );
}
