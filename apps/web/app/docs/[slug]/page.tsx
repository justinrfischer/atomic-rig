import { notFound } from 'next/navigation';
import { readFile } from 'fs/promises';
import { join } from 'path';
import Link from 'next/link';
import { Metadata } from 'next';

const docFiles = {
  'architecture': 'architecture.md',
  'avatar-loading-fix': 'avatar-loading-fix.md',
  'investigation-summary': 'investigation-summary.md',
  'save-load-code-review': 'save-load-code-review.md',
  'save-load-fix-summary': 'save-load-fix-summary.md',
  'save-load-test-fix': 'save-load-test-fix.md',
  'storage-migration-plan': 'storage-migration-plan.md',
  'transform-save-load-bug-fix': 'transform-save-load-bug-fix.md',
};

const docTitles = {
  'architecture': 'Architecture Overview',
  'avatar-loading-fix': 'Avatar Loading Fix',
  'investigation-summary': 'Investigation Summary',
  'save-load-code-review': 'Save & Load Code Review',
  'save-load-fix-summary': 'Save & Load Fix Summary',
  'save-load-test-fix': 'Save & Load Test Fix',
  'storage-migration-plan': 'Storage Migration Plan',
  'transform-save-load-bug-fix': 'Transform Save/Load Bug Fix',
};

export async function generateStaticParams() {
  return Object.keys(docFiles).map((slug) => ({
    slug,
  }));
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const title = docTitles[params.slug as keyof typeof docTitles] || 'Documentation';
  return {
    title: `${title} - Atomic Rig Docs`,
    description: `Atomic Rig documentation: ${title}`,
  };
}

export default async function DocPage({ params }: { params: { slug: string } }) {
  const fileName = docFiles[params.slug as keyof typeof docFiles];
  
  if (!fileName) {
    notFound();
  }

  let content: string;
  try {
    const docsPath = join(process.cwd(), 'docs', fileName);
    content = await readFile(docsPath, 'utf-8');
  } catch (error) {
    notFound();
  }

  const title = docTitles[params.slug as keyof typeof docTitles];

  return (
    <div className="min-h-screen bg-white">
      {/* Header - Clean Webflow style */}
      <header className="border-b border-gray-200 bg-white sticky top-0 z-10 shadow-sm">
        <div className="max-w-5xl mx-auto px-6 py-4">
          <div className="flex items-center gap-4">
            <Link 
              href="/docs"
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-gray-700 text-sm font-medium transition-colors flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              All Docs
            </Link>
            <div className="flex-1">
              <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
            </div>
          </div>
        </div>
      </header>

      {/* Content - Spacious and readable */}
      <main className="max-w-4xl mx-auto px-6 py-12">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-8">
          <Link href="/docs" className="hover:text-gray-900">Documentation</Link>
          <span>/</span>
          <span className="text-gray-900">{title}</span>
        </div>

        {/* Article */}
        <article className="prose prose-lg prose-blue max-w-none">
          <div className="bg-white rounded-xl border border-gray-200 p-10">
            <MarkdownContent content={content} />
          </div>
        </article>

        {/* Navigation Footer */}
        <nav className="mt-12 pt-8 border-t border-gray-200">
          <Link 
            href="/docs"
            className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 transition-colors font-medium"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            <span>Back to all documentation</span>
          </Link>
        </nav>
      </main>
    </div>
  );
}

function MarkdownContent({ content }: { content: string }) {
  // Simple markdown-to-HTML conversion for display
  // This is a basic implementation - you might want to use a library like react-markdown for production
  const lines = content.split('\n');
  const elements: React.ReactElement[] = [];
  let currentCodeBlock: string[] = [];
  let inCodeBlock = false;
  let codeLanguage = '';

  lines.forEach((line, i) => {
    // Code blocks
    if (line.startsWith('```')) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLanguage = line.slice(3).trim();
      } else {
        elements.push(
          <pre key={`code-${i}`} className="bg-gray-900 border border-gray-200 rounded-lg p-5 overflow-x-auto my-6 shadow-sm">
            <code className={`language-${codeLanguage} text-sm text-gray-100`}>
              {currentCodeBlock.join('\n')}
            </code>
          </pre>
        );
        currentCodeBlock = [];
        inCodeBlock = false;
        codeLanguage = '';
      }
      return;
    }

    if (inCodeBlock) {
      currentCodeBlock.push(line);
      return;
    }

    // Headers
    if (line.startsWith('# ')) {
      elements.push(<h1 key={i} className="text-4xl font-bold text-gray-900 mt-8 mb-4 pb-3 border-b border-gray-200">{line.slice(2)}</h1>);
    } else if (line.startsWith('## ')) {
      elements.push(<h2 key={i} className="text-3xl font-bold text-gray-900 mt-8 mb-3">{line.slice(3)}</h2>);
    } else if (line.startsWith('### ')) {
      elements.push(<h3 key={i} className="text-2xl font-semibold text-gray-800 mt-6 mb-2">{line.slice(4)}</h3>);
    } else if (line.startsWith('#### ')) {
      elements.push(<h4 key={i} className="text-xl font-semibold text-gray-700 mt-4 mb-2">{line.slice(5)}</h4>);
    }
    // Lists
    else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      const indent = line.search(/\S/);
      elements.push(
        <li key={i} className="text-gray-700 ml-4 my-1" style={{ marginLeft: `${indent * 8}px` }}>
          {line.trim().slice(2)}
        </li>
      );
    }
    // Numbered lists
    else if (/^\d+\.\s/.test(line.trim())) {
      const indent = line.search(/\S/);
      elements.push(
        <li key={i} className="text-gray-700 ml-4 list-decimal my-1" style={{ marginLeft: `${indent * 8}px` }}>
          {line.trim().replace(/^\d+\.\s/, '')}
        </li>
      );
    }
    // Horizontal rule
    else if (line.trim() === '---' || line.trim() === '***') {
      elements.push(<hr key={i} className="border-gray-200 my-8" />);
    }
    // Empty line
    else if (line.trim() === '') {
      elements.push(<div key={i} className="h-3" />);
    }
    // Regular paragraph
    else if (line.trim()) {
      // Handle inline code
      const parts = line.split('`');
      const formatted = parts.map((part, idx) => 
        idx % 2 === 1 ? 
          <code key={idx} className="bg-blue-50 px-2 py-0.5 rounded text-blue-700 text-sm font-mono border border-blue-100">{part}</code> : 
          part
      );
      
      elements.push(<p key={i} className="text-gray-700 leading-relaxed my-3">{formatted}</p>);
    }
  });

  return <div className="space-y-1">{elements}</div>;
}
