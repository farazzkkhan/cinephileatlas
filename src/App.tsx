import { useCallback, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Plus } from 'lucide-react';
import { AddLocationModal } from './components/AddLocationModal';
import { DetailDrawer } from './components/DetailDrawer';
import { FilterChips } from './components/FilterChips';
import { GlobeMap } from './components/GlobeMap';
import { MapControls } from './components/MapControls';
import { SearchBox } from './components/SearchBox';
import { SetupBanner } from './components/SetupBanner';
import { useLocations } from './hooks/useLocations';
import { searchGlobalMovieLocations } from './services/wikidataService';
import type { FilmingLocation, FilterChip, MapStyleMode } from './types/location';

export function App() {
  const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
  const hasApiKey = googleMapsApiKey.length > 0;

  const [activeFilter, setActiveFilter] = useState<FilterChip>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<FilmingLocation | null>(null);
  const [mapStyle, setMapStyle] = useState<MapStyleMode>('hybrid');
  const [flyToRequest, setFlyToRequest] = useState<{
    location: FilmingLocation;
    nonce: number;
  } | null>(null);
  const [panToCoordsRequest, setPanToCoordsRequest] = useState<{
    lat: number;
    lng: number;
    nonce: number;
  } | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [zoomDeltaRequest, setZoomDeltaRequest] = useState<{
    delta: number;
    nonce: number;
  } | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);

  const {
    filteredLocations,
    searchSuggestions,
    getSiblingLocations,
    addLocations,
    addCommunityLocation,
  } = useLocations(activeFilter, searchQuery);

  const handleSelectLocation = useCallback((location: FilmingLocation) => {
    setSelectedLocation(location);
    setFlyToRequest({ location, nonce: Date.now() });
  }, []);

  const handleSearchGlobalDatabase = useCallback(
    async (query: string): Promise<{ foundCount: number; error?: string }> => {
      try {
        const fetched = await searchGlobalMovieLocations(query);
        if (fetched.length === 0) {
          return { foundCount: 0 };
        }

        addLocations(fetched);
        setActiveFilter('All');
        const primary = fetched[0];
        setSelectedLocation(primary);
        setSearchQuery(primary.movieTitle);
        setFlyToRequest({ location: primary, nonce: Date.now() });
        return { foundCount: fetched.length };
      } catch {
        return {
          foundCount: 0,
          error: 'Could not reach Wikidata right now. Please try again in a moment.',
        };
      }
    },
    [addLocations]
  );

  const handleFilterChange = useCallback(
    (filter: FilterChip) => {
      setActiveFilter(filter);
      if (selectedLocation) {
        if (filter === 'Shot ≠ Set' && !selectedLocation.shotDiffersFromSet) {
          setSelectedLocation(null);
        } else if (
          filter !== 'All' &&
          filter !== 'Shot ≠ Set' &&
          !selectedLocation.genres.includes(filter)
        ) {
          setSelectedLocation(null);
        }
      }
    },
    [selectedLocation]
  );

  const handleCloseDrawer = useCallback(() => {
    setSelectedLocation(null);
  }, []);

  const handleResetGlobe = useCallback(() => {
    setSelectedLocation(null);
    setResetNonce((prev) => prev + 1);
  }, []);

  const handleToggleMapStyle = useCallback(() => {
    setMapStyle((prev) => (prev === 'hybrid' ? 'roadmap' : 'hybrid'));
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoomDeltaRequest({ delta: 1, nonce: Date.now() });
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomDeltaRequest({ delta: -1, nonce: Date.now() });
  }, []);

  const handleCoordsPicked = useCallback(
    (coords: { lat: number; lng: number }, panMap = false) => {
      setPickedCoords(coords);
      if (panMap) {
        setPanToCoordsRequest({ ...coords, nonce: Date.now() });
      }
    },
    []
  );

  const handleLocationSubmitted = useCallback(
    (created: FilmingLocation) => {
      addCommunityLocation(created);
      setActiveFilter('All');
      setIsAddModalOpen(false);
      setIsPickingOnMap(false);
      setPickedCoords(null);
      setSelectedLocation(created);
      setFlyToRequest({ location: created, nonce: Date.now() });
    },
    [addCommunityLocation]
  );

  const siblingLocations = useMemo(
    () => getSiblingLocations(selectedLocation),
    [getSiblingLocations, selectedLocation]
  );

  const appShell = (
    <main className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Full-Screen Interactive Globe Map */}
      <GlobeMap
        hasApiKey={hasApiKey}
        locations={filteredLocations}
        selectedLocation={selectedLocation}
        onSelectLocation={handleSelectLocation}
        mapStyle={mapStyle}
        flyToRequest={flyToRequest}
        panToCoordsRequest={panToCoordsRequest}
        resetNonce={resetNonce}
        zoomDeltaRequest={zoomDeltaRequest}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        onPickCoords={(coords) => handleCoordsPicked(coords, false)}
      />

      {/* Top-Left Floating Search Bar + Upgraded FilmAtlas Logo */}
      <SearchBox
        query={searchQuery}
        onQueryChange={setSearchQuery}
        suggestions={searchSuggestions}
        onSelectLocation={handleSelectLocation}
        onSearchGlobalDatabase={handleSearchGlobalDatabase}
      />

      {/* Floating Filter Chips */}
      <FilterChips
        activeFilter={activeFilter}
        onSelectFilter={handleFilterChange}
        totalCount={filteredLocations.length}
      />

      {/* Prominent Floating "+ Add Location" Public Submission Button */}
      <button
        type="button"
        onClick={() => {
          setIsAddModalOpen(true);
          setIsPickingOnMap(false);
        }}
        className={`fixed z-30 pointer-events-auto h-10 px-4 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-[0_3px_14px_rgba(220,38,38,0.45)] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer
          bottom-5 left-3 md:bottom-auto md:left-auto md:top-4 md:right-4 ${
            selectedLocation ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto' : ''
          }`}
      >
        <Plus className="w-4 h-4 stroke-[2.5]" />
        <span>Add Location</span>
      </button>

      {/* Bottom-Right Floating Map Controls */}
      <MapControls
        mapStyle={mapStyle}
        onToggleMapStyle={handleToggleMapStyle}
        onResetGlobe={handleResetGlobe}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        hideOnMobileSheet={Boolean(selectedLocation) || isPickingOnMap}
      />

      {/* Responsive Pin Detail Drawer (Desktop Left Panel / Mobile Bottom Sheet) */}
      <DetailDrawer
        location={selectedLocation}
        siblingLocations={siblingLocations}
        hasApiKey={hasApiKey}
        googleMapsApiKey={googleMapsApiKey}
        onClose={handleCloseDrawer}
        onSelectLocation={handleSelectLocation}
      />

      {/* Public "+ Add Filming Location" Modal + Pick on Map Flow */}
      <AddLocationModal
        isOpen={isAddModalOpen}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        hasGoogleMapsKey={hasApiKey}
        onTogglePickOnMap={setIsPickingOnMap}
        onCoordsPicked={handleCoordsPicked}
        onClose={() => {
          setIsAddModalOpen(false);
          setIsPickingOnMap(false);
        }}
        onLocationSubmitted={handleLocationSubmitted}
      />

      {/* Clean API Key Setup Banner when VITE_GOOGLE_MAPS_API_KEY is missing */}
      {!hasApiKey && !isAddModalOpen && <SetupBanner />}
    </main>
  );

  if (!hasApiKey) {
    return appShell;
  }

  return <APIProvider apiKey={googleMapsApiKey}>{appShell}</APIProvider>;
}

export default App;
