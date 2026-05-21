import { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import api, { estimateRide } from "../services/api";
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const RIDE_TYPES = [
  { id: "bike", label: "Bike", icon: "🏍️", base: 10, perKm: 4 },
  { id: "auto", label: "Auto", icon: "🛺", base: 20, perKm: 6 },
  { id: "standard", label: "Car", icon: "🚗", base: 30, perKm: 8 },
  { id: "comfort", label: "Comfort", icon: "🚙", base: 50, perKm: 12 },
  { id: "black", label: "Black", icon: "⬛", base: 80, perKm: 18 },
  { id: "parcel", label: "Parcel", icon: "📦", base: 25, perKm: 8 },
];

const INDIA_BOUNDS = [[6.4627, 68.1097], [35.5133, 97.3953]];
const INDIA_CENTER = [20.5937, 78.9629];

function LocationSetter({ coords }) {
  const map = useMap();
  useEffect(() => {
    if (coords) map.setView([coords.lat, coords.lng], 14);
  }, [coords, map]);
  return null;
}

const LOCAL_SECTORS = [
  // --- Panchkula ---
  { label: "Sector 1, Panchkula, Haryana, India", lat: 30.7185, lng: 76.8521 },
  { label: "Sector 2, Panchkula, Haryana, India", lat: 30.7061, lng: 76.8483 },
  { label: "Sector 3, Panchkula, Haryana, India", lat: 30.7011, lng: 76.8512 },
  { label: "Sector 4, Panchkula, Haryana, India", lat: 30.7012, lng: 76.8513 },
  { label: "Sector 5, Panchkula, Haryana, India", lat: 30.6972, lng: 76.8594 },
  { label: "Sector 6, Panchkula, Haryana, India", lat: 30.7032, lng: 76.8641 },
  { label: "Sector 7, Panchkula, Haryana, India", lat: 30.6941, lng: 76.8512 },
  { label: "Sector 8, Panchkula, Haryana, India", lat: 30.6902, lng: 76.8541 },
  { label: "Sector 9, Panchkula, Haryana, India", lat: 30.6931, lng: 76.8622 },
  { label: "Sector 10, Panchkula, Haryana, India", lat: 30.6862, lng: 76.8571 },
  { label: "Sector 11, Panchkula, Haryana, India", lat: 30.6893, lng: 76.8663 },
  { label: "Sector 12, Panchkula, Haryana, India", lat: 30.6821, lng: 76.8602 },
  { label: "Sector 12A, Panchkula, Haryana, India", lat: 30.6865, lng: 76.8481 },
  { label: "Sector 14, Panchkula, Haryana, India", lat: 30.6943, lng: 76.8431 },
  { label: "Sector 15, Panchkula, Haryana, India", lat: 30.6891, lng: 76.8372 },
  { label: "Sector 16, Panchkula, Haryana, India", lat: 30.6811, lng: 76.8412 },
  { label: "Sector 17, Panchkula, Haryana, India", lat: 30.6781, lng: 76.8492 },
  { label: "Sector 18, Panchkula, Haryana, India", lat: 30.6731, lng: 76.8582 },
  { label: "Sector 19, Panchkula, Haryana, India", lat: 30.6961, lng: 76.8352 },
  { label: "Sector 20, Panchkula, Haryana, India", lat: 30.6692, lng: 76.8361 },
  { label: "Sector 21, Panchkula, Haryana, India", lat: 30.6631, lng: 76.8452 },
  { label: "Sector 24, Panchkula, Haryana, India", lat: 30.6621, lng: 76.8652 },
  { label: "Sector 25, Panchkula, Haryana, India", lat: 30.6642, lng: 76.8831 },
  { label: "Sector 26, Panchkula, Haryana, India", lat: 30.6582, lng: 76.8921 },
  { label: "Sector 27, Panchkula, Haryana, India", lat: 30.6512, lng: 76.8991 },
  { label: "MDC Sector 4, Panchkula, Haryana, India", lat: 30.7152, lng: 76.8391 },
  { label: "MDC Sector 5, Panchkula, Haryana, India", lat: 30.7182, lng: 76.8421 },
  { label: "MDC Sector 6, Panchkula, Haryana, India", lat: 30.7222, lng: 76.8481 },

  // --- Chandigarh ---
  { label: "Sector 1, Chandigarh, India", lat: 30.7600, lng: 76.8020 },
  { label: "Sector 2, Chandigarh, India", lat: 30.7570, lng: 76.7960 },
  { label: "Sector 3, Chandigarh, India", lat: 30.7580, lng: 76.7860 },
  { label: "Sector 4, Chandigarh, India", lat: 30.7590, lng: 76.7760 },
  { label: "Sector 5, Chandigarh, India", lat: 30.7530, lng: 76.7990 },
  { label: "Sector 7, Chandigarh, India", lat: 30.7490, lng: 76.7990 },
  { label: "Sector 8, Chandigarh, India", lat: 30.7485, lng: 76.7885 },
  { label: "Sector 9, Chandigarh, India", lat: 30.7455, lng: 76.7945 },
  { label: "Sector 10, Chandigarh, India", lat: 30.7510, lng: 76.7850 },
  { label: "Sector 11, Chandigarh, India", lat: 30.7580, lng: 76.7735 },
  { label: "Sector 12, Chandigarh, India", lat: 30.7550, lng: 76.7620 },
  { label: "Sector 14, Chandigarh, India", lat: 30.7610, lng: 76.7660 },
  { label: "Sector 15, Chandigarh, India", lat: 30.7495, lng: 76.7665 },
  { label: "Sector 16, Chandigarh, India", lat: 30.7420, lng: 76.7780 },
  { label: "Sector 17, Chandigarh, India", lat: 30.7421, lng: 76.7865 },
  { label: "Sector 18, Chandigarh, India", lat: 30.7360, lng: 76.7890 },
  { label: "Sector 19, Chandigarh, India", lat: 30.7330, lng: 76.7985 },
  { label: "Sector 20, Chandigarh, India", lat: 30.7250, lng: 76.7925 },
  { label: "Sector 21, Chandigarh, India", lat: 30.7285, lng: 76.7820 },
  { label: "Sector 22, Chandigarh, India", lat: 30.7348, lng: 76.7725 },
  { label: "Sector 23, Chandigarh, India", lat: 30.7380, lng: 76.7600 },
  { label: "Sector 24, Chandigarh, India", lat: 30.7420, lng: 76.7510 },
  { label: "Sector 26, Chandigarh, India", lat: 30.7310, lng: 76.8120 },
  { label: "Sector 27, Chandigarh, India", lat: 30.7240, lng: 76.8090 },
  { label: "Sector 28, Chandigarh, India", lat: 30.7180, lng: 76.8030 },
  { label: "Sector 29, Chandigarh, India", lat: 30.7120, lng: 76.7980 },
  { label: "Sector 30, Chandigarh, India", lat: 30.7190, lng: 76.7920 },
  { label: "Sector 31, Chandigarh, India", lat: 30.7020, lng: 76.7980 },
  { label: "Sector 32, Chandigarh, India", lat: 30.7060, lng: 76.7850 },
  { label: "Sector 33, Chandigarh, India", lat: 30.7140, lng: 76.7790 },
  { label: "Sector 34, Chandigarh, India", lat: 30.7225, lng: 76.7780 },
  { label: "Sector 35, Chandigarh, India", lat: 30.7225, lng: 76.7645 },
  { label: "Sector 36, Chandigarh, India", lat: 30.7280, lng: 76.7530 },
  { label: "Sector 37, Chandigarh, India", lat: 30.7330, lng: 76.7420 },
  { label: "Sector 38, Chandigarh, India", lat: 30.7380, lng: 76.7320 },
  { label: "Sector 40, Chandigarh, India", lat: 30.7280, lng: 76.7320 },
  { label: "Sector 41, Chandigarh, India", lat: 30.7210, lng: 76.7360 },
  { label: "Sector 42, Chandigarh, India", lat: 30.7160, lng: 76.7450 },
  { label: "Sector 43, Chandigarh, India", lat: 30.7100, lng: 76.7570 },
  { label: "Sector 44, Chandigarh, India", lat: 30.7040, lng: 76.7660 },
  { label: "Sector 45, Chandigarh, India", lat: 30.6980, lng: 76.7750 },
  { label: "Sector 46, Chandigarh, India", lat: 30.6920, lng: 76.7820 },
  { label: "Sector 47, Chandigarh, India", lat: 30.6860, lng: 76.7910 },

  // --- Mohali ---
  { label: "Sector 55, Mohali, Punjab, India", lat: 30.7220, lng: 76.7290 },
  { label: "Sector 56, Mohali, Punjab, India", lat: 30.7170, lng: 76.7230 },
  { label: "Sector 57, Mohali, Punjab, India", lat: 30.7120, lng: 76.7160 },
  { label: "Sector 58, Mohali, Punjab, India", lat: 30.7050, lng: 76.7020 },
  { label: "Sector 59, Mohali, Punjab, India", lat: 30.6990, lng: 76.6960 },
  { label: "Sector 60, Mohali, Punjab, India", lat: 30.7085, lng: 76.7205 },
  { label: "Sector 61, Mohali, Punjab, India", lat: 30.7060, lng: 76.7250 },
  { label: "Sector 62, Mohali, Punjab, India", lat: 30.7020, lng: 76.7145 },
  { label: "Sector 63, Mohali, Punjab, India", lat: 30.6970, lng: 76.7290 },
  { label: "Sector 64, Mohali, Punjab, India", lat: 30.6880, lng: 76.7260 },
  { label: "Sector 65, Mohali, Punjab, India", lat: 30.6810, lng: 76.7350 },
  { label: "Sector 67, Mohali, Punjab, India", lat: 30.6850, lng: 76.7450 },
  { label: "Sector 68, Mohali, Punjab, India", lat: 30.6890, lng: 76.7350 },
  { label: "Sector 69, Mohali, Punjab, India", lat: 30.6920, lng: 76.7250 },
  { label: "Sector 70, Mohali, Punjab, India", lat: 30.6975, lng: 76.7170 },
  { label: "Sector 71, Mohali, Punjab, India", lat: 30.7025, lng: 76.7095 },
  { label: "Sector 72, Mohali, Punjab, India", lat: 30.7090, lng: 76.6990 },
  { label: "Sector 73, Mohali, Punjab, India", lat: 30.7160, lng: 76.6890 },
  { label: "Sector 74, Mohali, Punjab, India", lat: 30.7220, lng: 76.6790 },
  { label: "Sector 76, Mohali, Punjab, India", lat: 30.6870, lng: 76.7160 },
  { label: "Sector 77, Mohali, Punjab, India", lat: 30.6810, lng: 76.7080 },
  { label: "Sector 78, Mohali, Punjab, India", lat: 30.6760, lng: 76.7180 },
  { label: "Sector 79, Mohali, Punjab, India", lat: 30.6690, lng: 76.7100 },
  { label: "Sector 80, Mohali, Punjab, India", lat: 30.6640, lng: 76.7220 },
  { label: "Sector 82, Mohali, Punjab, India", lat: 30.6550, lng: 76.7260 },

  // --- Zirakpur ---
  { label: "VIP Road, Zirakpur, Punjab, India", lat: 30.6415, lng: 76.8205 },
  { label: "Lohgarh, Zirakpur, Punjab, India", lat: 30.6480, lng: 76.8180 },
  { label: "Baltana, Zirakpur, Punjab, India", lat: 30.6620, lng: 76.8190 },
  { label: "Dhakoli, Zirakpur, Punjab, India", lat: 30.6550, lng: 76.8390 },
  { label: "Peer Muchalla, Zirakpur, Punjab, India", lat: 30.6720, lng: 76.8590 },
  { label: "Nabha Sahib, Zirakpur, Punjab, India", lat: 30.6280, lng: 76.8090 },
  { label: "Gazipur, Zirakpur, Punjab, India", lat: 30.6320, lng: 76.8290 },
  { label: "Singhpura, Zirakpur, Punjab, India", lat: 30.6220, lng: 76.8190 }
];

// Autocomplete input using Nominatim and Local Tricity Sectors Database
function LocationInput({ value, onChange, onSelect, placeholder, dotStyle }) {
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const debounceRef = useRef(null);

  const handleChange = (e) => {
    const val = e.target.value;
    onChange(val);
    clearTimeout(debounceRef.current);
    if (val.length < 3) { setSuggestions([]); return; }

    const normalizedVal = val.toLowerCase();
    const localMatches = LOCAL_SECTORS.filter(sector => 
      sector.label.toLowerCase().includes(normalizedVal)
    ).map(sector => ({
      display_name: sector.label,
      lat: sector.lat.toString(),
      lon: sector.lng.toString()
    }));

    // Instantly set local matches for responsive feedback
    setSuggestions(localMatches);
    setShowSuggestions(true);

    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(val)}&format=json&addressdetails=1&limit=6&countrycodes=in`,
          { headers: { 'Accept-Language': 'en' } }
        );
        const data = await res.json();
        
        // Merge Nominatim results, preserving local matches at the top & deduplicating
        setSuggestions(prev => {
          const combined = [...prev];
          data.forEach(item => {
            const exists = combined.some(c => 
              c.display_name.toLowerCase().split(",")[0].trim() === item.display_name.toLowerCase().split(",")[0].trim()
            );
            if (!exists) {
              combined.push(item);
            }
          });
          return combined;
        });
      } catch { /* retain current suggestions if network fails */ }
    }, 400);
  };

  const handleSelect = (item) => {
    const label = item.display_name.split(",").slice(0, 3).join(", ");
    onChange(label);
    onSelect({ lat: parseFloat(item.lat), lng: parseFloat(item.lon), label });
    setSuggestions([]);
    setShowSuggestions(false);
  };

  return (
    <div className="relative z-30">
      <span className={`absolute left-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full ${dotStyle}`}></span>
      <input
        value={value}
        onChange={handleChange}
        onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
        onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
        className="w-full bg-white/5 border border-white/10 rounded-2xl pl-8 pr-4 py-3.5 text-sm text-luxe-silver outline-none focus:border-luxe-gold hover:border-luxe-gold/50 transition-all duration-300"
        placeholder={placeholder}
        autoComplete="off"
      />
      {showSuggestions && suggestions.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-[#111] border border-[#2a2a2a] rounded-xl overflow-hidden z-50 shadow-xl">
          {suggestions.map((item, i) => {
            const parts = item.display_name.split(",");
            const main = parts.slice(0, 2).join(",");
            const sub = parts.slice(2, 4).join(",");
            return (
              <button
                key={i}
                onMouseDown={() => handleSelect(item)}
                className="w-full text-left px-4 py-3 hover:bg-[#1a1a1a] transition-colors border-b border-[#1e1e1e] last:border-0"
              >
                <div className="text-sm text-white truncate">{main}</div>
                <div className="text-xs text-gray-500 truncate mt-0.5">{sub}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function RiderDashboard() {
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();

  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [savingEmergency, setSavingEmergency] = useState(false);

  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [pickupCoords, setPickupCoords] = useState(null);
  const [destCoords, setDestCoords] = useState(null);
  const [rideType, setRideType] = useState("standard");
  const [promoCode, setPromoCode] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash"); 
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [userCoords, setUserCoords] = useState(null);
  const [locationLabel, setLocationLabel] = useState("Detecting location...");
  const [estimate, setEstimate] = useState({ distance: 0, duration: 0, fare: { total: 0, baseFare: 0, distanceFare: 0 } });
  const [walletBalance, setWalletBalance] = useState(null);

  // Fetch wallet balance — also refreshes on window focus (catches post-ride deduction)
  useEffect(() => {
    const fetch = () =>
      api.get("/wallet").then(({ data }) => setWalletBalance(data.wallet.balance)).catch(() => {});
    fetch();
    window.addEventListener("focus", fetch);
    return () => window.removeEventListener("focus", fetch);
  }, []);

  const selectedRide = RIDE_TYPES.find((r) => r.id === rideType);

  useEffect(() => {
    if (!navigator.geolocation) { setLocationLabel("Location unavailable"); return; }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const coords = { lat, lng };
        setUserCoords(coords);
        setPickupCoords(coords);
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
            { headers: { 'Accept-Language': 'en' } }
          );
          const data = await res.json();
          const label = data.address?.suburb || data.address?.neighbourhood ||
            data.address?.city_district || data.address?.city || "Current location";
          setLocationLabel(label);
          setPickup(label);
        } catch {
          setLocationLabel("Current location");
          setPickup("Current location");
        }
      },
      () => {
        const fallback = { lat: 28.6139, lng: 77.2090 };
        setUserCoords(fallback);
        setPickupCoords(fallback);
        setLocationLabel("New Delhi");
        setPickup("New Delhi");
      }
    );
  }, []);

  const fetchEstimate = async () => {
    if (!pickupCoords || !destCoords) return;
    try {
      const { data } = await estimateRide(pickupCoords, destCoords, rideType, promoCode);
      setEstimate(data);
    } catch {
      setEstimate({ distance: 0, duration: 0, fare: { total: 0, baseFare: 0, distanceFare: 0 } });
    }
  };

  useEffect(() => {
    const timer = setTimeout(fetchEstimate, 500);
    return () => clearTimeout(timer);
  }, [pickupCoords, destCoords, rideType, promoCode]);

  // Haversine fallback so we always have a distance even if estimate API failed
  const haversine = (lat1, lng1, lat2, lng2) => {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return parseFloat((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
  };

  const handleBook = async () => {
    if (!pickup || !pickupCoords) {
      setError("Please select a pickup location");
      return;
    }
    if (!destination || !destCoords) {
      setError("Please select a destination");
      return;
    }
    // Guard: emergency contact missing
    if (!user?.emergencyContact?.phone) {
      setShowEmergencyModal(true);
      return;
    }
    // Guard: wallet payment with insufficient balance
    if (paymentMethod === "wallet" && walletBalance !== null && walletBalance < (estimate.fare.total || 0)) {
      setError(`Insufficient wallet balance (₹${walletBalance}). Please top up or choose Cash.`);
      return;
    }
    setError("");
    setLoading(true);
    try {
      // Use estimate values if available, else compute fallback
      const distance = estimate.distance > 0
        ? estimate.distance
        : haversine(pickupCoords.lat, pickupCoords.lng, destCoords.lat, destCoords.lng);
      const duration = estimate.duration > 0
        ? estimate.duration
        : Math.max(5, Math.round((distance / 50) * 60 * 1.5));

      const payload = {
        pickup:      { address: pickup,      coordinates: pickupCoords },
        destination: { address: destination, coordinates: destCoords },
        rideType,
        distance,
        duration,
        promoCode,
        payment: { method: paymentMethod },
      };
      if (scheduledAt) {
        payload.scheduledAt = new Date(scheduledAt).toISOString();
      }

      const { data } = await api.post("/rides", payload);
      navigate(`/ride/${data.ride._id}`);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to book ride. Is the server running?");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveEmergency = async () => {
    if (!emergencyName || !emergencyPhone) {
      setError("Please fill in both name and phone.");
      return;
    }
    setSavingEmergency(true);
    try {
      const { data } = await api.put("/auth/guardian", {
        emergencyContact: { name: emergencyName, phone: emergencyPhone }
      });
      updateUser({ emergencyContact: data.user.emergencyContact });
      setShowEmergencyModal(false);
      // Automatically resume booking after modal closes
      setTimeout(() => handleBook(), 500);
    } catch (err) {
      setError("Failed to save emergency contact");
    } finally {
      setSavingEmergency(false);
    }
  };

  return (
    <div className="min-h-screen bg-luxe-black text-luxe-silver relative font-sans">
      {/* Map */}
      <div className="absolute inset-0 z-0">
        <MapContainer
          center={INDIA_CENTER}
          zoom={5}
          minZoom={5}
          maxZoom={18}
          maxBounds={INDIA_BOUNDS}
          maxBoundsViscosity={1.0}
          style={{ height: '100%', width: '100%' }}
          zoomControl={true}
          scrollWheelZoom={true}
          dragging={true}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; CARTO'
            bounds={INDIA_BOUNDS}
          />
          {userCoords && (
            <>
              <LocationSetter coords={userCoords} />
              <Marker position={[userCoords.lat, userCoords.lng]} />
            </>
          )}
          {destCoords && <Marker position={[destCoords.lat, destCoords.lng]} />}
        </MapContainer>
        <div className="absolute inset-0 bg-black opacity-40 pointer-events-none" />
      </div>

      {/* UI */}
      <div className="relative z-10">
        <div className="px-6 py-5 flex justify-between items-center glass border-b-0 z-50 relative">
          <div>
            <h1 className="text-2xl tracking-[0.3em] font-serif text-luxe-gold">VELOUR</h1>
            <p className="text-[10px] text-luxe-gold-muted tracking-[0.4em] mt-0.5 ml-1">RIDE</p>
          </div>
          <div className="flex items-center gap-3">
            {user?.role === "admin" && (
              <button onClick={() => navigate("/admin")}
                className="flex items-center gap-1.5 bg-luxe-gold/15 border border-luxe-gold/30 hover:border-luxe-gold/70 rounded-full px-4 py-2 transition-all duration-300 shadow-luxe-gold/10">
                <span className="text-sm">👑</span>
                <span className="text-xs font-semibold text-luxe-gold">Admin HQ</span>
              </button>
            )}
            {/* Wallet balance chip */}
            <button onClick={() => navigate("/wallet")}
              className="flex items-center gap-1.5 bg-white/5 border border-white/10
                hover:border-luxe-gold/50 rounded-full px-4 py-2 transition-all duration-300 shadow-sm">
              <span className="text-sm">💳</span>
              <span className="text-xs font-semibold text-luxe-gold">
                {walletBalance !== null
                  ? `₹${walletBalance.toLocaleString("en-IN")}`
                  : "Wallet"}
              </span>
            </button>
            <button onClick={logout} className="text-xs font-medium text-gray-500 hover:text-luxe-gold transition-colors">Sign out</button>
          </div>
        </div>

        {userCoords && (
          <div className="flex justify-center mt-4">
            <div className="bg-black bg-opacity-70 border border-[#333] rounded-full px-4 py-1.5 flex items-center gap-2">
              <span className="w-2 h-2 bg-white rounded-full animate-pulse"></span>
              <span className="text-xs text-gray-300">{locationLabel}</span>
            </div>
          </div>
        )}

        <div className="max-w-md mx-auto px-6 py-8 space-y-6 animate-fade-in relative z-10">
          <div className="glass-card rounded-3xl p-6 space-y-5 relative z-20">
            <div>
              <label className="text-xs text-luxe-gold-muted font-medium tracking-widest block mb-2.5">PICKUP</label>
              <LocationInput
                value={pickup}
                onChange={setPickup}
                onSelect={(s) => { setPickupCoords({ lat: s.lat, lng: s.lng }); setPickup(s.label); setUserCoords({ lat: s.lat, lng: s.lng }); }}
                placeholder="Search pickup location..."
                dotStyle="bg-luxe-gold shadow-[0_0_8px_rgba(212,175,55,0.6)]"
              />
            </div>
            <div className="w-px h-6 bg-white/10 ml-4"></div>
            <div>
              <label className="text-xs text-luxe-gold-muted font-medium tracking-widest block mb-2.5">DESTINATION</label>
              <LocationInput
                value={destination}
                onChange={setDestination}
                onSelect={(s) => { setDestCoords({ lat: s.lat, lng: s.lng }); setDestination(s.label); }}
                placeholder="Search destination..."
                dotStyle="border-2 border-luxe-silver"
              />
            </div>
          </div>

          <div>
            <p className="text-xs text-luxe-gold-muted font-medium tracking-widest mb-3">SELECT RIDE</p>
            <div className="grid grid-cols-3 gap-3">
              {RIDE_TYPES.map((r) => (
                <button key={r.id} onClick={() => setRideType(r.id)}
                  className={`glass rounded-2xl p-4 text-center transition-all duration-300 ${rideType === r.id ? "border-luxe-gold shadow-luxe-gold bg-luxe-gold/10 scale-105" : "border-white/5 hover:border-luxe-gold/40 hover:bg-white/5"}`}>
                  <div className="text-2xl mb-1.5">{r.icon}</div>
                  <div className="text-sm font-medium text-luxe-silver">{r.label}</div>
                  <div className="text-xs text-luxe-gold-muted mt-1 font-mono">₹{r.base}+</div>
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Promo Code (Optional)"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              className="flex-1 bg-white/5 border border-white/10 rounded-2xl px-5 py-3.5 text-sm text-luxe-silver outline-none focus:border-luxe-gold hover:border-luxe-gold/50 transition-all duration-300"
            />
            <button onClick={fetchEstimate} className="bg-white/10 border border-white/10 px-5 py-3.5 rounded-2xl text-sm font-medium hover:bg-white/20 hover:text-luxe-gold transition-all duration-300">
              Apply
            </button>
          </div>

          <div className="glass-card rounded-3xl p-6 space-y-3">
            {estimate.fare.promoDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-400 font-medium"><span>Promo discount</span><span>-₹{estimate.fare.promoDiscount}</span></div>
            )}
            {estimate.distance > 0 ? (
              <>
                <div className="flex justify-between text-xs text-luxe-gold-muted mt-2 uppercase tracking-wide">
                  <span>ETA {estimate.duration} min</span>
                  <span className="font-semibold text-luxe-gold">₹{estimate.fare.total.toFixed(0)}</span>
                </div>
                <div className="flex justify-between text-sm text-gray-400"><span>Base fare</span><span className="font-mono">₹{estimate.fare.baseFare || 0}</span></div>
                <div className="flex justify-between text-sm text-gray-400"><span>Distance ({estimate.distance} km)</span><span className="font-mono">₹{estimate.fare.distanceFare || 0}</span></div>
                <div className="flex justify-between text-sm text-gray-400"><span>Est. time ({estimate.duration} min)</span><span className="font-mono">₹0</span></div>
                <div className="flex justify-between font-medium text-white pt-4 border-t border-white/10 text-lg"><span>Total estimate</span><span className="text-luxe-gold font-semibold">₹{estimate.fare.total}</span></div>
              </>
            ) : (
              <div className="flex justify-between text-xs text-gray-500 mt-2 uppercase tracking-wide">
                <span>Enter locations for estimate</span>
                <span>--</span>
              </div>
            )}
          </div>

          {error && <p className="text-red-400 text-sm text-center">{error}</p>}

          <div className="space-y-4 pt-2">
            <div>
              <p className="text-xs text-luxe-gold-muted font-medium tracking-widest mb-2 uppercase">Schedule for Later (Optional)</p>
              <input 
                type="datetime-local" 
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                min={new Date().toISOString().slice(0, 16)}
                className="w-full bg-white/5 border border-white/10 rounded-2xl px-5 py-3 text-sm text-luxe-silver outline-none focus:border-luxe-gold hover:border-luxe-gold/50 transition-all duration-300"
              />
            </div>
            <select 
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-2xl px-5 py-3.5 text-sm text-luxe-silver outline-none focus:border-luxe-gold hover:border-luxe-gold/50 transition-all duration-300 appearance-none cursor-pointer"
            >
              <option value="cash" className="bg-luxe-dark text-white">Cash</option>
              <option value="upi" className="bg-luxe-dark text-white">UPI</option>
              <option value="card" className="bg-luxe-dark text-white">Card</option>
              <option value="wallet" className="bg-luxe-dark text-white">Wallet</option>
            </select>
            <button onClick={handleBook} disabled={loading || !pickup || !destination || !pickupCoords || !destCoords}
              className="w-full bg-gold-gradient text-luxe-black rounded-2xl py-4.5 font-bold tracking-wide hover:shadow-luxe-gold transform hover:-translate-y-0.5 transition-all duration-300 disabled:opacity-40 disabled:hover:translate-y-0 disabled:hover:shadow-none disabled:cursor-not-allowed text-base">
              {loading ? "BOOKING..." : estimate.fare.total > 0 ? `REQUEST RIDE · ₹${estimate.fare.total}` : "REQUEST RIDE"}
            </button>
          </div>
        </div>
      </div>

      {/* Emergency Contact Modal */}
      {showEmergencyModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[9999] p-6 backdrop-blur-sm">
          <div className="bg-[#141414] border border-white/10 rounded-3xl p-6 w-full max-w-sm space-y-5 shadow-2xl">
            <div className="text-center">
              <div className="text-3xl mb-3">🛡️</div>
              <h2 className="text-lg font-bold text-white mb-1 tracking-wide">Emergency Contact Required</h2>
              <p className="text-xs text-gray-400">For your safety, VelourRide requires an emergency contact before your first ride.</p>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-[10px] text-luxe-gold-muted font-medium tracking-widest block mb-2">CONTACT NAME</label>
                <input 
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  placeholder="e.g., Jane Doe"
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-luxe-gold outline-none transition-colors"
                />
              </div>
              <div>
                <label className="text-[10px] text-luxe-gold-muted font-medium tracking-widest block mb-2">CONTACT PHONE</label>
                <input 
                  type="tel"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  placeholder="e.g., +91 98765 43210"
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-luxe-gold outline-none transition-colors"
                />
              </div>
              <button 
                onClick={handleSaveEmergency}
                disabled={savingEmergency || !emergencyName || !emergencyPhone}
                className="w-full bg-luxe-gold text-black font-bold py-3.5 rounded-xl hover:bg-luxe-gold/90 transition-colors disabled:opacity-50"
              >
                {savingEmergency ? "Saving..." : "Save & Continue Booking"}
              </button>
              <button 
                onClick={() => setShowEmergencyModal(false)}
                className="w-full text-xs text-gray-500 hover:text-white py-2 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}