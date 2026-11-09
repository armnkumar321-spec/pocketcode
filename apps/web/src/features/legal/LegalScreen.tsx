import { Link } from 'react-router';
import { useT } from '../../app/prefs';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Markdown } from '../problems/Markdown';
import privacy from './privacy.md?raw';
import terms from './terms.md?raw';
import { standaloneLink } from '../../ui/styles';

const DOCS = { privacy, terms } as const;

/** Privacy policy and terms (Blueprint §16 launch gate). Static, so they work offline too. */
function LegalScreen({ doc }: { doc: keyof typeof DOCS }) {
  const t = useT();
  return (
    <>
      <ScreenHeader title={t(doc === 'privacy' ? 'legal.privacy' : 'legal.terms')} />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <article
          className="mx-auto flex max-w-2xl flex-col gap-3 p-4 pb-10 [&_h2]:pt-2 [&_h2]:text-base [&_h2]:font-semibold"
          data-testid={`legal-${doc}`}
        >
          <Markdown>{DOCS[doc]}</Markdown>
          <Link
            to={doc === 'privacy' ? '/terms' : '/privacy'}
            className={`${standaloneLink} text-sm text-accent`}
          >
            {t(doc === 'privacy' ? 'legal.terms' : 'legal.privacy')}
          </Link>
        </article>
      </main>
    </>
  );
}

export const PrivacyRoute = () => <LegalScreen doc="privacy" />;
export const TermsRoute = () => <LegalScreen doc="terms" />;
