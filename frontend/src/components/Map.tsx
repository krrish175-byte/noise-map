"use client";

import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import Map, { Source, Layer, MapRef } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import useWebSocket from "react-use-websocket";
import { Mic, Loader2, Info, Activity } from "lucide-react";
import toast from "react-hot-toast";
import { useNoiseSampler } from "@/hooks/useNoiseSampler";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8080/ws/live";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

export default function MapComponent() {
  const mapRef = useRef<MapRef>(null);
  const { sampleNoise, isSampling, dbLevel, error } = useNoiseSampler();
  const [stats, setStats] = useState({ median: 0, count: 0, loudest: 0 });
  const [heatmapData, setHeatmapData] = useState<any>({ type: "FeatureCollection", features: [] });
  const [pulsesData, setPulsesData] = useState<any>({ type: "FeatureCollection", features: [] });
  const [viewState, setViewState] = useState({
    longitude: 77.5946,
    latitude: 12.9716,
    zoom: 12,
    pitch: 45,
    bearing: 0
  });

  const { sendJsonMessage, lastJsonMessage } = useWebSocket(WS_URL, {
    shouldReconnect: () => true,
  });

  // Get user location on mount
  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setViewState((prev) => ({
          ...prev,
          longitude: pos.coords.longitude,
          latitude: pos.coords.latitude,
          zoom: 13
        }));
      },
      () => console.warn("Geolocation denied.")
    );
  }, []);

  const updateBBox = useCallback(() => {
    if (!mapRef.current) return;
    const bounds = mapRef.current.getMap().getBounds();
    sendJsonMessage({
      MinLat: bounds.getSouth(),
      MaxLat: bounds.getNorth(),
      MinLng: bounds.getWest(),
      MaxLng: bounds.getEast(),
    });
  }, [sendJsonMessage]);

  const fetchHeatmap = useCallback(async () => {
    if (!mapRef.current) return;
    const bounds = mapRef.current.getMap().getBounds();
    try {
      const res = await fetch(
        `${API_URL}/api/heatmap?minLat=${bounds.getSouth()}&maxLat=${bounds.getNorth()}&minLng=${bounds.getWest()}&maxLng=${bounds.getEast()}`
      );
      const data = await res.json();
      setHeatmapData(data);
      
      if (data.features) {
        let max = 0;
        let count = 0;
        const vals: number[] = [];
        data.features.forEach((f: any) => {
          count += f.properties.reading_count;
          if (f.properties.db_median > max) max = f.properties.db_median;
          vals.push(f.properties.db_median);
        });
        vals.sort((a,b) => a-b);
        const med = vals.length > 0 ? vals[Math.floor(vals.length/2)] : 0;
        setStats({ median: med, count, loudest: max });
      }
    } catch (err) {
      console.error("Heatmap fetch error:", err);
    }
  }, []);

  // Update bounding box and fetch heatmap when viewport changes
  useEffect(() => {
    updateBBox();
    fetchHeatmap();
  }, [viewState, updateBBox, fetchHeatmap]);

  // Periodic refresh
  useEffect(() => {
    const interval = setInterval(fetchHeatmap, 10000);
    return () => clearInterval(interval);
  }, [fetchHeatmap]);

  // Handle incoming WebSocket messages
  useEffect(() => {
    if (!lastJsonMessage) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const reading = lastJsonMessage as any;
    
    const newPulse = {
      type: "Feature",
      geometry: { type: "Point", coordinates: [reading.lng, reading.lat] },
      properties: { db: reading.db, id: Date.now() },
    };
    
    setPulsesData((prev: any) => ({
      type: "FeatureCollection",
      features: [...prev.features, newPulse]
    }));
    
    setTimeout(() => {
      setPulsesData((prev: any) => ({
        type: "FeatureCollection",
        features: prev.features.filter((f: any) => f.properties.id !== newPulse.properties.id)
      }));
    }, 2000);
  }, [lastJsonMessage]);

  const handleMeasure = async () => {
    if (isSampling) return;
    try {
      const db = await sampleNoise();
      if (db !== null) {
        navigator.geolocation.getCurrentPosition(async (pos) => {
          let city = "Unknown";
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`);
            const data = await res.json();
            city = data.address?.city || data.address?.town || data.address?.village || data.address?.county || "Unknown";
          } catch (err) {
            console.error("Reverse geocoding failed", err);
          }

          const reading = {
            db: db,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            city: city,
            timestamp: new Date().toISOString(),
          };
          
          const res = await fetch(`${API_URL}/api/readings`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(reading),
          });

          if (!res.ok) {
            if (res.status === 429) {
              toast.error("You are measuring too fast! Please wait a moment.", { icon: "⏳" });
            } else {
              toast.error("Failed to submit reading.");
            }
          } else {
            toast.success(`Successfully measured ${db.toFixed(1)} dB!`, { icon: "🎙️" });
            fetchHeatmap();
          }
        }, (geoErr) => {
          toast.error("Location access denied. We need your location to map the noise.", { icon: "📍" });
        });
      }
    } catch (err: any) {
      if (err.name === "NotAllowedError" || err.message.includes("Permission denied")) {
        toast.error("Microphone access denied. Please allow microphone permissions to measure.", { icon: "🎤" });
      } else {
        toast.error("Failed to sample noise.");
      }
    }
  };

  const getLabel = (db: number) => {
    if (db < 45) return { t: "Quiet", c: "text-emerald-400", bg: "bg-emerald-500/20", border: "border-emerald-500/50" };
    if (db < 65) return { t: "Moderate", c: "text-amber-400", bg: "bg-amber-500/20", border: "border-amber-500/50" };
    if (db < 80) return { t: "Loud", c: "text-orange-500", bg: "bg-orange-500/20", border: "border-orange-500/50" };
    return { t: "Very Loud", c: "text-rose-500", bg: "bg-rose-500/20", border: "border-rose-500/50" };
  };

  const heatmapLayerStyle = useMemo(() => ({
    id: "heatmap-layer",
    type: "fill",
    paint: {
      "fill-color": [
        "step",
        ["get", "db_median"],
        "#10b981", // < 45 Emerald
        45,
        "#f59e0b", // 45-65 Amber
        65,
        "#f97316", // 65-80 Orange
        80,
        "#ef4444", // > 80 Rose
      ],
      "fill-opacity": [
        "match",
        ["get", "confidence"],
        "low", 0.3,
        "medium", 0.6,
        "high", 0.8,
        0.5,
      ],
      "fill-outline-color": "rgba(255,255,255,0.15)",
    }
  } as any), []);

  const pulseLayerStyle = useMemo(() => ({
    id: "pulse-layer",
    type: "circle",
    paint: {
      "circle-radius": [
        "interpolate", ["linear"], ["zoom"],
        10, 4,
        15, 12
      ],
      "circle-color": "#ffffff",
      "circle-opacity": 0.9,
      "circle-blur": 0.5,
      "circle-stroke-width": 2,
      "circle-stroke-color": "rgba(255,255,255,0.5)"
    }
  } as any), []);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#050505] text-white font-sans selection:bg-indigo-500/30">
      
      {/* Map Background */}
      <div className="absolute inset-0 z-0">
        <Map
          ref={mapRef}
          {...viewState}
          onMove={evt => setViewState(evt.viewState)}
          mapStyle="https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"
          attributionControl={false}
        >
          <Source id="heatmap-source" type="geojson" data={heatmapData}>
            <Layer {...heatmapLayerStyle} />
          </Source>
          
          <Source id="pulse-source" type="geojson" data={pulsesData}>
            <Layer {...pulseLayerStyle} />
          </Source>
        </Map>
      </div>

      {/* Decorative ambient gradient glow behind UI */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute -top-[20%] -right-[10%] w-[50%] h-[50%] rounded-full bg-indigo-600/10 blur-[120px]"></div>
        <div className="absolute -bottom-[10%] -left-[10%] w-[60%] h-[40%] rounded-full bg-blue-600/10 blur-[100px]"></div>
      </div>

      {/* Top Panel (Live Stats) - Premium Glassmorphism */}
      <div className="absolute top-6 right-6 z-10 w-72">
        <div className="relative p-5 rounded-3xl bg-black/40 backdrop-blur-2xl border border-white/10 shadow-[0_8px_32px_0_rgba(0,0,0,0.5)] overflow-hidden">
          {/* Subtle inner top highlight */}
          <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"></div>
          
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest">Live Viewport</h2>
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
              </span>
              <span className="text-[10px] font-medium text-indigo-300">LIVE</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-4xl font-black tracking-tight text-white drop-shadow-md">
                {stats.median > 0 ? stats.median.toFixed(0) : "--"}
              </div>
              <div className="text-xs font-medium text-gray-500 mt-1">Median dB</div>
            </div>
            <div>
              <div className="text-4xl font-black tracking-tight text-white drop-shadow-md">
                {stats.loudest > 0 ? stats.loudest.toFixed(0) : "--"}
              </div>
              <div className="text-xs font-medium text-gray-500 mt-1">Loudest dB</div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-white/5 flex items-center justify-between">
            <div className="text-xs font-medium text-gray-400 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" /> Recent pings
            </div>
            <div className="text-sm font-bold text-white">{stats.count}</div>
          </div>
        </div>
      </div>

      {/* Bottom Sheet - Premium Glassmorphism */}
      <div className="absolute bottom-0 inset-x-0 p-6 z-10 flex flex-col items-center pb-10">
        <div className="w-full max-w-md relative">
          
          {/* Animated radar rings when sampling */}
          {isSampling && (
            <div className="absolute -inset-10 z-0 flex items-center justify-center pointer-events-none">
              <div className="absolute w-full h-full rounded-full border border-indigo-500/30 animate-ping-slow"></div>
              <div className="absolute w-[80%] h-[80%] rounded-full border border-purple-500/20 animate-radar-spin bg-gradient-to-tr from-transparent via-indigo-500/5 to-transparent"></div>
            </div>
          )}

          <div className="relative z-10 bg-[#111113]/80 backdrop-blur-3xl border border-white/10 rounded-[2rem] p-8 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.7)] flex flex-col items-center text-center overflow-hidden transition-all duration-500">
            {/* Inner glow effect */}
            <div className="absolute inset-0 bg-gradient-to-b from-white/[0.02] to-transparent pointer-events-none"></div>

            <h1 className="text-2xl font-bold tracking-tight mb-2 text-white/90">How loud is it here?</h1>
            <p className="text-xs font-medium text-gray-400 mb-8 flex flex-col items-center gap-1 bg-white/5 py-2 px-4 rounded-xl border border-white/5">
              <span className="flex items-center gap-1.5 text-white/80"><Info className="w-3.5 h-3.5" /> Privacy First</span>
              <span>We sample noise level for 2 seconds. No audio is recorded or stored.</span>
            </p>

            {/* Result Display */}
            {dbLevel !== null && !isSampling && (
              <div className="mb-8 flex flex-col items-center animate-in slide-in-from-bottom-4 fade-in duration-500">
                <div className="flex items-baseline gap-1.5 mb-2">
                  <span className="text-6xl font-black tracking-tighter text-white drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]">
                    {dbLevel.toFixed(1)}
                  </span>
                  <span className="text-2xl font-bold text-gray-500">dB</span>
                </div>
                <div className={`text-sm font-bold tracking-widest uppercase py-1 px-4 rounded-full border ${getLabel(dbLevel).bg} ${getLabel(dbLevel).border} ${getLabel(dbLevel).c}`}>
                  {getLabel(dbLevel).t}
                </div>
              </div>
            )}

            {error && <div className="text-red-400 text-sm font-medium mb-6 bg-red-500/10 py-2 px-4 rounded-xl border border-red-500/20">{error}</div>}

            {/* Primary Action Button */}
            <button
              onClick={handleMeasure}
              disabled={isSampling}
              className={`
                group relative w-full flex items-center justify-center gap-3 font-bold text-lg py-4 px-8 rounded-2xl transition-all duration-300
                ${isSampling 
                  ? "bg-indigo-600 text-white scale-[0.98] shadow-[0_0_30px_rgba(79,70,229,0.3)]" 
                  : "bg-white text-black hover:scale-[1.02] active:scale-[0.98] hover:shadow-[0_0_40px_rgba(255,255,255,0.2)]"
                }
              `}
            >
              {isSampling ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-white" />
                  <span className="tracking-wide">Sampling Audio...</span>
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5 text-black" />
                  <span className="tracking-wide">Measure Now</span>
                </>
              )}
              
              {/* Glossy overlay for button */}
              {!isSampling && (
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-transparent via-white/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
