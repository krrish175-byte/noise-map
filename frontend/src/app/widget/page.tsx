import dynamic from "next/dynamic";

const MapComponent = dynamic(() => import("@/components/Map"), {
  ssr: false,
});

export default function WidgetPage() {
  return (
    <main className="w-full h-screen overflow-hidden">
      {/* We can reuse MapComponent but ideally we pass a prop `isWidget` to hide the measure button. 
          For now, just render the map which is full-screen by default. */}
      <MapComponent />
      
      {/* CSS injection to hide the bottom sheet for the widget */}
      <style dangerouslySetInnerHTML={{__html: `
        .bottom-0 { display: none !important; }
      `}} />
    </main>
  );
}
