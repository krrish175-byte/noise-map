"use client";

import React, { useState, useEffect } from "react";

export default function CitiesPage() {
  const [cities, setCities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"}/api/cities`)
      .then(res => res.json())
      .then(data => {
        setCities(data || []);
        setLoading(false);
      })
      .catch(err => {
        console.error("Failed to load cities", err);
        setLoading(false);
      });
  }, []);

  return (
    <main className="min-h-screen bg-black text-white p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl font-bold mb-2 tracking-tight">Global Leaderboard</h1>
        <p className="text-gray-400 mb-8">The loudest cities right now, powered by crowdsourced measurements.</p>
        
        <div className="bg-white/5 rounded-3xl border border-white/10 overflow-hidden backdrop-blur-md">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 text-gray-400 text-sm uppercase tracking-wider">
                <th className="p-4 font-medium">Rank</th>
                <th className="p-4 font-medium">City</th>
                <th className="p-4 font-medium">Median dB</th>
                <th className="p-4 font-medium">Readings (24h)</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} className="p-4 text-center text-gray-500">Loading live data...</td></tr>
              ) : cities.length === 0 ? (
                <tr><td colSpan={4} className="p-4 text-center text-gray-500">No data available. Go measure!</td></tr>
              ) : (
                cities.map((city, idx) => (
                  <tr key={city.name} className="border-t border-white/5 hover:bg-white/5 transition-colors">
                    <td className="p-4 text-xl font-bold text-gray-500">#{idx + 1}</td>
                    <td className="p-4 text-lg font-semibold">{city.name}</td>
                    <td className="p-4">
                      <span className={`inline-block px-3 py-1 rounded-full text-sm font-bold ${
                        city.db > 75 ? "bg-red-500/20 text-red-400" : 
                        city.db > 70 ? "bg-orange-500/20 text-orange-400" : "bg-emerald-500/20 text-emerald-400"
                      }`}>
                        {city.db} dB
                      </span>
                    </td>
                    <td className="p-4 text-gray-400">{city.count.toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
