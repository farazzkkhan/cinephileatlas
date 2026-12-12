import { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Plus, Stamp } from 'lucide-react';
import { AddLocationModal } from './components/AddLocationModal';
import { DetailDrawer } from './components/DetailDrawer';
import { FilterChips } from './components/FilterChips';
import { FilterSheet } from './components/FilterSheet';
import { GlobeMap } from './components/GlobeMap';
import { MapControls } from './components/MapControls';
import { NearMeSheet, type NearbySpotItem } from './components/NearMeSheet';
import { PassportDrawer } from './components/PassportDrawer';
import { SearchBox } from './components/SearchBox';
import { SetupBanner } from './components/SetupBanner';
import { TourBar } from './components/TourBar';
import { useLocations } from './hooks/useLocations';
import { userProgressService } from './services/userProgressService';
import { searchGlobalMovieLocations } from './services/wikidataService';
import type {
  ActiveTour,
  EraFilter,
  FilmingLocation,
  FilterChip,
  MapStyleMode,
  MediaFilter,
  PassportFilter,
} from './types/location';
import { buildOptimalTourRoute, haversineDistanceKm } from './utils/geoUtils';

export function App() {
  const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
  const hasApiKey = googleMapsApiKey.length > 0;

  // Discovery Filters
  const [activeFilter, setActiveFilter] = useState<FilterChip>('All');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('All');
  const [eraFilter, setEraFilter] = useState<EraFilter>('All Eras');
  const [passportFilter, setPassportFilter] = useState<PassportFilter>('all');
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  // User Passport (Visited & Bucket List)
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  const [bucketListIds, setBucketListIds] = useState<string[]>([]);
  const [isPassportOpen, setIsPassportOpen] = useState(false);

  // Search & Selection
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
    zoom?: number;
    nonce: number;
  } | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [zoomDeltaRequest, setZoomDeltaRequest] = useState<{
    delta: number;
    nonce: number;
  } | null>(null);

  // Near Me GPS State
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isNearMeOpen, setIsNearMeOpen] = useState(false);
  const [isLocatingUser, setIsLocatingUser] = useState(false);
  const [nearMeError, setNearMeError] = useState<string | null>(null);

  // Active Walking Tour
  const [activeTour, setActiveTour] = useState<ActiveTour | null>(null);

  // Add Location Flow
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Hydrate Passport from localStorage
  useEffect(() => {
    userProgressService.load().then((state) => {
      setVisitedIds(state.visitedIds);
      setBucketListIds(state.bucketListIds);
    });
  }, []);

  const persistProgress = useCallback((nextVisited: string[], nextBucket: string[]) => {
    void userProgressService.save({
      visitedIds: nextVisited,
      bucketListIds: nextBucket,
    });
  }, []);

  const handleToggleVisited = useCallback(
    (id: string) => {
      setVisitedIds((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
        persistProgress(next, bucketListIds);
        return next;
      });
    },
    [bucketListIds, persistProgress]
  );

  const handleToggleBucketList = useCallback(
    (id: string) => {
      setBucketListIds((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
        persistProgress(visitedIds, next);
        return next;
      });
    },
    [visitedIds, persistProgress]
  );

  const {
    allLocations,
    filteredLocations,
    searchSuggestions,
    getSiblingLocations,
    getCityLocations,
    getTitleLocations,
    topTourCities,
    addLocations,
    addCommunityLocation,
  } = useLocations({
    activeFilter,
    mediaFilter,
    eraFilter,
    passportFilter,
    visitedIds,
    bucketListIds,
    searchQuery,
  });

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
        setMediaFilter('All');
        setEraFilter('All Eras');
        setPassportFilter('all');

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

  const handleResetAllFilters = useCallback(() => {
    setActiveFilter('All');
    setMediaFilter('All');
    setEraFilter('All Eras');
    setPassportFilter('all');
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setSelectedLocation(null);
  }, []);

  const handleResetGlobe = useCallback(() => {
    setSelectedLocation(null);
    setActiveTour(null);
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

  // "Surprise Me": random pin from active filtered pins
  const handleSurpriseMe = useCallback(() => {
    const pool = filteredLocations.length > 0 ? filteredLocations : allLocations;
    if (pool.length === 0) return;

    const candidates =
      pool.length > 1 && selectedLocation
        ? pool.filter((l) => l.id !== selectedLocation.id)
        : pool;
    const randomLoc = candidates[Math.floor(Math.random() * candidates.length)];
    if (randomLoc) {
      handleSelectLocation(randomLoc);
    }
  }, [filteredLocations, allLocations, selectedLocation, handleSelectLocation]);

  // "Filmed Near Me": browser geolocation + nearest pins sorted by distance
  const handleNearMe = useCallback(() => {
    setIsNearMeOpen(true);
    setSelectedLocation(null);
    setNearMeError(null);

    if (!navigator.geolocation) {
      setNearMeError('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setPanToCoordsRequest({ ...coords, zoom: 11, nonce: Date.now() });
        setIsLocatingUser(false);
      },
      (err) => {
        setIsLocatingUser(false);
        if (err.code === err.PERMISSION_DENIED) {
          setNearMeError(
            'Location permission was denied. Allow location access in your browser settings to discover filming spots near you.'
          );
        } else {
          setNearMeError('Unable to determine your GPS position right now. Please try again.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, []);

  const nearbySpots = useMemo<NearbySpotItem[]>(() => {
    if (!userLocation) return [];
    const pool = filteredLocations.length > 0 ? filteredLocations : allLocations;
    return pool
      .map((loc) => ({
        location: loc,
        distanceKm: haversineDistanceKm(userLocation, loc),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 12);
  }, [userLocation, filteredLocations, allLocations]);

  // Walking Tours
  const handleStartCityTour = useCallback(
    (city: string, startStop?: FilmingLocation) => {
      const cityLocs = getCityLocations(city);
      if (cityLocs.length < 2) return;
      const { stops, totalDistanceKm } = buildOptimalTourRoute(cityLocs, startStop, 9);
      if (stops.length === 0) return;

      setActiveTour({
        id: `city-${city}-${Date.now()}`,
        title: `${city} Filming Tour`,
        subtitle: `${stops.length} filming spots`,
        stops,
        totalDistanceKm,
      });
      setSelectedLocation(stops[0]);
    },
    [getCityLocations]
  );

  const handleStartTitleTour = useCallback(
    (title: string, startStop?: FilmingLocation) => {
      const titleLocs = getTitleLocations(title);
      if (titleLocs.length < 2) return;
      const { stops, totalDistanceKm } = buildOptimalTourRoute(titleLocs, startStop, 9);
      if (stops.length === 0) return;

      setActiveTour({
        id: `title-${title}-${Date.now()}`,
        title: `${title} Tour`,
        subtitle: `${stops.length} filming spots`,
        stops,
        totalDistanceKm,
      });
      setSelectedLocation(stops[0]);
    },
    [getTitleLocations]
  );

  const handleCoordsPicked = useCallback(
    (coords: { lat: number; lng: number }, panMap = false) => {
      setPickedCoords(coords);
      if (panMap) {
        setPanToCoordsRequest({ ...coords, zoom: 15, nonce: Date.now() });
      }
    },
    []
  );

  const handleLocationSubmitted = useCallback(
    (created: FilmingLocation) => {
      addCommunityLocation(created);
      handleResetAllFilters();
      setIsAddModalOpen(false);
      setIsPickingOnMap(false);
      setPickedCoords(null);
      setSelectedLocation(created);
      setFlyToRequest({ location: created, nonce: Date.now() });
    },
    [addCommunityLocation, handleResetAllFilters]
  );

  const siblingLocations = useMemo(
    () => getSiblingLocations(selectedLocation),
    [getSiblingLocations, selectedLocation]
  );

  const cityLocationCount = useMemo(
    () => (selectedLocation ? getCityLocations(selectedLocation.realCity).length : 0),
    [getCityLocations, selectedLocation]
  );

  const activeFilterCount =
    (activeFilter !== 'All' ? 1 : 0) +
    (mediaFilter !== 'All' ? 1 : 0) +
    (eraFilter !== 'All Eras' ? 1 : 0) +
    (passportFilter !== 'all' ? 1 : 0);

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
        visitedIds={visitedIds}
        bucketListIds={bucketListIds}
        userLocation={userLocation}
        activeTour={activeTour}
      />

      {/* Top-Left Floating Search Bar + Mobile Filters Button */}
      <SearchBox
        query={searchQuery}
        onQueryChange={setSearchQuery}
        suggestions={searchSuggestions}
        onSelectLocation={handleSelectLocation}
        onSearchGlobalDatabase={handleSearchGlobalDatabase}
        activeFilterCount={activeFilterCount}
        onOpenMobileFilters={() => setIsMobileFilterOpen(true)}
      />

      {/* Desktop Filter Strip */}
      <FilterChips
        activeFilter={activeFilter}
        onSelectFilter={setActiveFilter}
        mediaFilter={mediaFilter}
        onSelectMediaFilter={setMediaFilter}
        eraFilter={eraFilter}
        onSelectEraFilter={setEraFilter}
        totalCount={filteredLocations.length}
      />

      {/* Mobile Compact Filter Sheet */}
      <FilterSheet
        isOpen={isMobileFilterOpen}
        onClose={() => setIsMobileFilterOpen(false)}
        activeFilter={activeFilter}
        onSelectFilter={setActiveFilter}
        mediaFilter={mediaFilter}
        onSelectMediaFilter={setMediaFilter}
        eraFilter={eraFilter}
        onSelectEraFilter={setEraFilter}
        passportFilter={passportFilter}
        onSelectPassportFilter={setPassportFilter}
        onResetAll={handleResetAllFilters}
        totalCount={filteredLocations.length}
      />

      {/* Top-Right Desktop / Bottom-Left Mobile Action Stack: Passport + Add Location */}
      <div
        style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        className={`fixed z-25 pointer-events-auto flex flex-col md:flex-row items-start md:items-center gap-2 transition-opacity ${
          selectedLocation || isNearMeOpen || activeTour
            ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto'
            : ''
        } left-3 md:bottom-auto md:left-auto md:top-4 md:right-4`}
      >
        <button
          type="button"
          onClick={() => setIsPassportOpen(true)}
          aria-label="Open My Passport"
          className="min-h-[44px] px-3.5 rounded-full bg-white/95 backdrop-blur-md text-slate-900 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-transform active:scale-95"
        >
          <Stamp className="w-4 h-4 text-amber-600" />
          <span>Passport</span>
          {(visitedIds.length > 0 || bucketListIds.length > 0) && (
            <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] leading-none">
              {visitedIds.length}/{bucketListIds.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setIsAddModalOpen(true);
            setIsPickingOnMap(false);
          }}
          className="min-h-[44px] px-4 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-[0_3px_14px_rgba(220,38,38,0.45)] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span className="hidden sm:inline">Add Location</span>
          <span className="sm:hidden">Add</span>
        </button>
      </div>

      {/* Walking Tours Launcher / Active Tour Floating Bar */}
      <TourBar
        activeTour={activeTour}
        selectedLocationId={selectedLocation?.id ?? null}
        isDrawerOpen={Boolean(selectedLocation)}
        topTourCities={topTourCities}
        onStartCityTour={(city) => handleStartCityTour(city)}
        onSelectStop={handleSelectLocation}
        onExitTour={() => setActiveTour(null)}
        hideLauncherOnMobile={Boolean(selectedLocation) || isNearMeOpen || isPickingOnMap}
      />

      {/* Right-Side Thumb-Friendly Map Controls */}
      <MapControls
        mapStyle={mapStyle}
        onToggleMapStyle={handleToggleMapStyle}
        onResetGlobe={handleResetGlobe}
        onSurpriseMe={handleSurpriseMe}
        onNearMe={handleNearMe}
        isLocatingUser={isLocatingUser}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        hideOnMobileSheet={
          Boolean(selectedLocation) || isPickingOnMap || isNearMeOpen || Boolean(activeTour)
        }
      />

      {/* Nearest Filming Spots Sheet */}
      <NearMeSheet
        isOpen={isNearMeOpen}
        isLocating={isLocatingUser}
        error={nearMeError}
        nearbySpots={nearbySpots}
        onClose={() => setIsNearMeOpen(false)}
        onSelectLocation={handleSelectLocation}
      />

      {/* My Passport Drawer */}
      <PassportDrawer
        isOpen={isPassportOpen}
        onClose={() => setIsPassportOpen(false)}
        allLocations={allLocations}
        visitedIds={visitedIds}
        bucketListIds={bucketListIds}
        passportFilter={passportFilter}
        onChangePassportFilter={setPassportFilter}
        onToggleVisited={handleToggleVisited}
        onToggleBucketList={handleToggleBucketList}
        onSelectLocation={handleSelectLocation}
      />

      {/* Responsive Pin Detail Drawer */}
      <DetailDrawer
        location={selectedLocation}
        siblingLocations={siblingLocations}
        cityLocationCount={cityLocationCount}
        hasApiKey={hasApiKey}
        googleMapsApiKey={googleMapsApiKey}
        isVisited={selectedLocation ? visitedIds.includes(selectedLocation.id) : false}
        isBucketListed={selectedLocation ? bucketListIds.includes(selectedLocation.id) : false}
        onToggleVisited={handleToggleVisited}
        onToggleBucketList={handleToggleBucketList}
        onStartCityTour={(city, stop) => handleStartCityTour(city, stop)}
        onStartTitleTour={(title, stop) => handleStartTitleTour(title, stop)}
        onClose={handleCloseDrawer}
        onSelectLocation={handleSelectLocation}
      />

      {/* Public "+ Add Filming Location" Modal */}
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
      {!hasApiKey && !isAddModalOpen && !isPassportOpen && !isNearMeOpen && <SetupBanner />}
    </main>
  );

  if (!hasApiKey) {
    return appShell;
  }

  return <APIProvider apiKey={googleMapsApiKey}>{appShell}</APIProvider>;
}

export default App;
