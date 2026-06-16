"use client";

import React, { useState, useEffect } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

export default function ExplorePage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"}/api/explore`)
      .then(res => res.json())
      .then(apiData => {
        // Map data to the format Recharts expects, ensuring all 24 hours exist
        const formatted = Array.from({ length: 24 }).map((_, i) => {
          const found = apiData?.find((d: any) => d.hour === i);
          return {
            hour: `${i}:00`,
            db: found ? found.db : 0,
          };
        });
        setData(formatted);
        setLoading(false);
      })
      .catch(err => {
        console.error("Failed to load explore data", err);
        setLoading(false);
      });
  }, []);

  return (
    <main className="min-h-screen bg-black text-white p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl font-bold mb-2 tracking-tight">Time-of-Day Analysis</h1>
        <p className="text-gray-400 mb-8">When is the city actually quiet? View average noise levels by hour over the last 24 hours.</p>
        
        <div className="bg-white/5 rounded-3xl border border-white/10 p-6 backdrop-blur-md">
          <h2 className="text-xl font-semibold mb-6">24-Hour Global Pattern</h2>
          <div className="h-80 w-full">
            {loading ? (
              <div className="h-full w-full flex items-center justify-center text-gray-500">Loading live data...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data}>
                  <XAxis dataKey="hour" stroke="#888" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} stroke="#888" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: "#000", border: "1px solid #333", borderRadius: "8px" }}
                    formatter={(value: any) => [`${Number(value).toFixed(1)} dB`, "Noise Level"]}
                  />
                  <Line 
                    type="monotone" 
                    dataKey="db" 
                    stroke="#FF9800" 
                    strokeWidth={3} 
                    dot={{ fill: "#FF9800", r: 4 }} 
                    activeDot={{ r: 6 }} 
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
