import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-white flex items-center justify-center">
      <div className="text-center px-6 max-w-2xl">
        {/* Sad Robot */}
        <div className="text-9xl mb-8">🤖</div>
        
        {/* Error Message */}
        <h1 className="text-7xl font-bold text-gray-900 mb-4">404</h1>
        <h2 className="text-3xl font-semibold text-gray-800 mb-6">
          Documentation Not Found
        </h2>
        
        <p className="text-lg text-gray-600 max-w-md mx-auto mb-8 leading-relaxed">
          Oops! This documentation page seems to have wandered off into the robot assembly line. 
          Maybe it's getting some upgrades? 🔧
        </p>
        
        {/* Error Code */}
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-6 max-w-sm mx-auto mb-10">
          <code className="text-sm font-mono text-gray-700 block">
            System.docs.load(&quot;unknown&quot;) 
            <span className="text-red-600 font-bold"> ✗</span>
            <br />
            <span className="text-gray-500">Error: Resource not found</span>
          </code>
        </div>
        
        {/* Action Buttons */}
        <div className="flex items-center justify-center gap-4 flex-wrap">
          <Link
            href="/docs"
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium shadow-sm"
          >
            ← Back to Documentation
          </Link>
          <Link
            href="/"
            className="px-6 py-3 bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 rounded-lg transition-colors font-medium"
          >
            Go to App
          </Link>
        </div>
        
        {/* Fun Footer */}
        <div className="mt-12 text-gray-500 text-sm">
          <p>Lost? Try pressing Ctrl+Z in real life 😅</p>
        </div>
      </div>
    </div>
  );
}
