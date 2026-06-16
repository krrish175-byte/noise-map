export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-black text-white p-8 font-sans flex flex-col items-center">
      <div className="max-w-2xl w-full">
        <h1 className="text-4xl font-bold mb-8 tracking-tight">Privacy Policy</h1>
        
        <div className="space-y-8 text-gray-300">
          <section>
            <h2 className="text-2xl font-semibold text-white mb-3">This is a measurement app, not a recording app.</h2>
            <p className="leading-relaxed">
              When you tap &quot;Measure Now&quot;, your browser samples the ambient noise level for exactly two seconds to calculate a single number (the Decibel or dB level).
            </p>
          </section>

          <section className="bg-white/5 p-6 rounded-2xl border border-white/10">
            <h2 className="text-xl font-semibold text-white mb-3 flex items-center gap-2">
              <span className="text-red-400">×</span> What we NEVER collect
            </h2>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>Audio recordings:</strong> No audio data is ever transmitted from your device.</li>
              <li><strong>Waveforms:</strong> We do not keep the shape of the sound.</li>
              <li><strong>Personal Identifiers:</strong> We don&apos;t know who you are. No accounts, no cookies.</li>
              <li><strong>IP Addresses:</strong> Your IP address is used only for rate-limiting (preventing spam) and is dropped immediately.</li>
            </ul>
          </section>

          <section className="bg-white/5 p-6 rounded-2xl border border-white/10">
            <h2 className="text-xl font-semibold text-white mb-3 flex items-center gap-2">
              <span className="text-green-400">✓</span> What we DO collect
            </h2>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>Decibel level:</strong> A single float number (e.g., 67.3 dB).</li>
              <li><strong>Location:</strong> GPS coordinates so we know where to place the reading on the map.</li>
              <li><strong>Timestamp:</strong> When the reading was taken.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-white mb-3">How long data lives</h2>
            <p className="leading-relaxed">
              Every noise reading is strictly ephemeral. Readings automatically expire and are permanently deleted from our database after <strong>30 minutes</strong>. We do this because noise data is only useful when it reflects the current, real-time state of the city. We do not build historical profiles of locations based on user submissions.
            </p>
          </section>
          
          <div className="pt-8 border-t border-white/10">
            <a href="/" className="text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors">
              ← Back to Map
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
