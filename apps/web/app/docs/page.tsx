import { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Atomic Rig Docs - The Manual',
  description: 'Documentation for building awesome robot avatars',
};

interface DocLink {
  title: string;
  description: string;
  href: string;
  emoji: string;
  category: 'architecture' | 'fixes' | 'migrations';
}

const docs: DocLink[] = [
  {
    title: 'Architecture Overview',
    description: 'The blueprints of our mechanical marvel - how everything fits together',
    href: '/docs/architecture',
    emoji: '🏗️',
    category: 'architecture',
  },
  {
    title: 'Avatar Loading Fix',
    description: 'Teaching robots to wake up properly',
    href: '/docs/avatar-loading-fix',
    emoji: '🤖',
    category: 'fixes',
  },
  {
    title: 'Investigation Summary',
    description: 'Detective work and robot mysteries solved',
    href: '/docs/investigation-summary',
    emoji: '🔍',
    category: 'architecture',
  },
  {
    title: 'Save & Load Code Review',
    description: 'Making sure robots remember who they are',
    href: '/docs/save-load-code-review',
    emoji: '💾',
    category: 'fixes',
  },
  {
    title: 'Save & Load Fix Summary',
    description: 'No more amnesia for our mechanical friends',
    href: '/docs/save-load-fix-summary',
    emoji: '🔧',
    category: 'fixes',
  },
  {
    title: 'Save & Load Test Fix',
    description: 'Testing robot memory circuits',
    href: '/docs/save-load-test-fix',
    emoji: '🧪',
    category: 'fixes',
  },
  {
    title: 'Storage Migration Plan',
    description: 'Moving the warehouse to a bigger warehouse',
    href: '/docs/storage-migration-plan',
    emoji: '📦',
    category: 'migrations',
  },
  {
    title: 'Transform Save/Load Bug Fix',
    description: 'Keeping robots in their proper position and pose',
    href: '/docs/transform-save-load-bug-fix',
    emoji: '⚙️',
    category: 'fixes',
  },
];

const categoryLabels = {
  architecture: { label: 'Architecture & Design', emoji: '📐' },
  fixes: { label: 'Fixes & Debugging', emoji: '🔧' },
  migrations: { label: 'Migrations & Upgrades', emoji: '🚀' },
};

export default function DocsPage() {
  const docsByCategory = {
    architecture: docs.filter(d => d.category === 'architecture'),
    fixes: docs.filter(d => d.category === 'fixes'),
    migrations: docs.filter(d => d.category === 'migrations'),
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Header - Clean and minimal like Webflow University */}
      <header className="border-b border-gray-200 bg-white sticky top-0 z-10 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-5">
          <div className="flex items-center justify-between gap-6">
            <div className="flex items-center gap-3">
              <span className="text-3xl">🤖</span>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">
                  Atomic Rig Documentation
                </h1>
                <p className="text-sm text-gray-500">
                  Everything you need to build amazing robot avatars
                </p>
              </div>
            </div>
            
            {/* Search Bar - Webflow style */}
            <div className="hidden md:flex items-center flex-1 max-w-md">
              <div className="relative w-full">
                <input
                  type="text"
                  placeholder="Search documentation..."
                  className="w-full px-4 py-2.5 pl-10 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                />
                <svg 
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
                  fill="none" 
                  stroke="currentColor" 
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            </div>
            
            <Link 
              href="/"
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium text-sm whitespace-nowrap"
            >
              Back to App
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-16">
        {/* Hero Section */}
        <section className="mb-20 text-center relative">
          {/* Subtle gradient background */}
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-blue-50 to-white rounded-3xl blur-3xl opacity-50"></div>
          
          <div className="inline-flex items-center gap-2 bg-blue-50 text-blue-700 px-4 py-2 rounded-full text-sm font-medium mb-6">
            <span>🎉</span>
            <span>Learn how to build robot avatars — visually</span>
          </div>
          <h2 className="text-5xl font-bold text-gray-900 mb-6 leading-tight">
            Build, customize, and export<br />modular 3D robot avatars
          </h2>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto leading-relaxed">
            Everything you need to know about our modular avatar construction system. 
            From architecture deep-dives to bug fixes and migration guides.
          </p>
        </section>

        {/* Quick Stats - Subtle badges */}
        <div className="flex flex-wrap justify-center gap-6 mb-20">
          <div className="flex items-center gap-2 px-5 py-3 bg-gray-50 rounded-lg">
            <span className="text-2xl">📚</span>
            <div>
              <div className="text-2xl font-bold text-gray-900">{docs.length}</div>
              <div className="text-xs text-gray-500 uppercase tracking-wide">Docs</div>
            </div>
          </div>
          <div className="flex items-center gap-2 px-5 py-3 bg-gray-50 rounded-lg">
            <span className="text-2xl">🔧</span>
            <div>
              <div className="text-2xl font-bold text-gray-900">{docsByCategory.fixes.length}</div>
              <div className="text-xs text-gray-500 uppercase tracking-wide">Fixes</div>
            </div>
          </div>
          <div className="flex items-center gap-2 px-5 py-3 bg-gray-50 rounded-lg">
            <span className="text-2xl">🚀</span>
            <div>
              <div className="text-2xl font-bold text-gray-900">{docsByCategory.migrations.length}</div>
              <div className="text-xs text-gray-500 uppercase tracking-wide">Migrations</div>
            </div>
          </div>
        </div>

        {/* Documentation Categories - Webflow style sections */}
        {(Object.entries(docsByCategory) as [keyof typeof docsByCategory, DocLink[]][]).map(([category, categoryDocs]) => {
          const categoryInfo = categoryLabels[category];
          
          return (
            <section key={category} className="mb-16">
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{categoryInfo.emoji}</span>
                  <h3 className="text-3xl font-bold text-gray-900">
                    {categoryInfo.label}
                  </h3>
                </div>
                <div className="text-blue-600 font-medium text-sm hover:text-blue-700 cursor-pointer">
                  View all →
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {categoryDocs.map((doc) => (
                  <Link
                    key={doc.href}
                    href={doc.href}
                    className="group bg-white border border-gray-200 rounded-xl p-6 hover:shadow-xl hover:border-gray-300 transition-all duration-200"
                  >
                    <div className="flex items-start gap-5">
                      <div className="text-5xl flex-shrink-0 group-hover:scale-110 transition-transform duration-200">
                        {doc.emoji}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 uppercase tracking-wide">
                            {categoryInfo.label.split(' ')[0]}
                          </span>
                        </div>
                        <h4 className="text-lg font-semibold text-gray-900 mb-2 group-hover:text-blue-600 transition-colors">
                          {doc.title}
                        </h4>
                        <p className="text-sm text-gray-600 leading-relaxed line-clamp-2">
                          {doc.description}
                        </p>
                        <div className="mt-4 flex items-center text-blue-600 text-sm font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                          <span>Read documentation</span>
                          <svg className="ml-1 w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                          </svg>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}

        {/* Footer - Clean and subtle */}
        <footer className="mt-24 pt-12 border-t border-gray-200">
          <div className="text-center space-y-4">
            <div className="flex items-center justify-center gap-2 text-gray-400">
              <span className="text-sm">Built with</span>
              <span className="text-red-500">❤️</span>
              <span className="text-sm">by the Atomic Rig team</span>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs text-gray-400">
              <span className="w-2 h-2 bg-green-500 rounded-full"></span>
              <span>All systems operational</span>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
