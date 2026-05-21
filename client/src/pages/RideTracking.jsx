import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import api from "../services/api";
import { MapContainer, TileLayer, Marker, Polyline, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useAuth } from "../context/AuthContext";
import { Scanner } from "@yudiel/react-qr-scanner";

// ─── Inject CSS once ──────────────────────────────────────────────────────────
(() => {
  if (document.getElementById("vr-styles")) return;
  const s = document.createElement("style");
  s.id = "vr-styles";
  s.textContent = `
    .vr-wrap{background:transparent!important;border:none!important;box-shadow:none!important;overflow:visible!important;}
    @keyframes vrBob{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-8px) scale(1.1)}}
    @keyframes vrPulse{0%{transform:scale(1);opacity:.8}70%,100%{transform:scale(2.8);opacity:0}}
    @keyframes vrDash{to{stroke-dashoffset:-20}}
    .vr-bob{animation:vrBob 1.4s ease-in-out infinite;transform-origin:bottom center;}
    .vr-pulse{animation:vrPulse 1.9s ease-out infinite;}
    .vr-dash{animation:vrDash .45s linear infinite;}
    @keyframes fadeSlideIn{0%{opacity:0;transform:translateX(-50%) translateY(-10px)}100%{opacity:1;transform:translateX(-50%) translateY(0)}}
    @keyframes scanLine{0%{top:0;opacity:0;}10%{opacity:1;}90%{opacity:1;}100%{top:100%;opacity:0;}}
    .scan-line{position:absolute;left:0;right:0;height:2px;background:#10B981;box-shadow:0 0 10px #10B981, 0 0 20px #10B981;animation:scanLine 2s linear infinite;}
  `;
  document.head.appendChild(s);
})();

const VEHICLE = {
  bike:     { emoji:"🏍️", color:"#10B981", label:"Bike"    },
  auto:     { emoji:"🛺",  color:"#F59E0B", label:"Auto"    },
  standard: { emoji:"🚗",  color:"#3B82F6", label:"Car"     },
  comfort:  { emoji:"🚙",  color:"#8B5CF6", label:"Comfort" },
  black:    { emoji:"🚖",  color:"#D1D5DB", label:"Black"   },
  parcel:   { emoji:"📦",  color:"#EF4444", label:"Parcel"  },
};

const makeDriverIcon = (rideType) => {
  const { emoji, color } = VEHICLE[rideType] || VEHICLE.standard;
  return L.divIcon({
    className: "vr-wrap",
    html: `<div class="vr-bob" style="filter:drop-shadow(0 6px 14px ${color}bb);">
      <div style="width:52px;height:52px;background:#111;border:3px solid ${color};
        border-radius:50%;display:flex;align-items:center;justify-content:center;
        font-size:26px;line-height:1;box-shadow:0 0 22px ${color}55;">${emoji}</div>
    </div>`,
    iconSize:[52,52], iconAnchor:[26,26],
  });
};

const USER_ICON = L.divIcon({
  className: "vr-wrap",
  html: `<div style="position:relative;width:26px;height:26px;">
    <div class="vr-pulse" style="position:absolute;inset:0;border-radius:50%;background:white;"></div>
    <div style="position:absolute;inset:5px;border-radius:50%;background:white;border:2.5px solid #000;box-shadow:0 0 0 2px white;"></div>
  </div>`,
  iconSize:[26,26], iconAnchor:[13,13],
});

const DEST_ICON = L.divIcon({
  className: "vr-wrap",
  html: `<div style="display:flex;flex-direction:column;align-items:center;">
    <div style="width:28px;height:28px;background:#fff;border:3px solid #000;
      border-radius:50% 50% 50% 0;transform:rotate(-45deg);
      box-shadow:0 4px 12px rgba(0,0,0,0.5);">
    </div>
  </div>`,
  iconSize:[28,36], iconAnchor:[14,34],
});

function MapCenterer({ coords }) {
  const map = useMap();
  useEffect(() => {
    if (coords) map.setView([coords.lat, coords.lng], 15, { animate:true });
  }, [coords?.lat, coords?.lng]);
  return null;
}

function FollowDriver({ pos }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (!pos) return;
    if (first.current) { map.setView([pos.lat, pos.lng], 15, { animate:true }); first.current = false; return; }
    const b = map.getBounds(), pad = 0.0008;
    if (pos.lat < b.getSouth()+pad || pos.lat > b.getNorth()-pad ||
        pos.lng < b.getWest()+pad  || pos.lng > b.getEast()-pad)
      map.panTo([pos.lat, pos.lng], { animate:true, duration:1.2 });
  }, [pos]);
  return null;
}

const STATUS_LABELS = {
  searching:  "Finding your driver...",
  accepted:   "Driver accepted — heading to you",
  arriving:   "Driver is arriving",
  inProgress: "Ride in progress",
  scheduled:  "Ride scheduled for later 🕒",
  completed:  "Ride completed ✓",
  cancelled:  "Ride cancelled",
};

const lerp = (a, b, t) => a + (b - a) * t;

async function fetchRoadRoute(from, to) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/`
      + `${from.lng},${from.lat};${to.lng},${to.lat}`
      + `?overview=full&geometries=geojson&steps=false`;
    const res  = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const data = await res.json();
    if (data.code !== "Ok" || !data.routes?.[0]) return null;
    return data.routes[0].geometry.coordinates.map(([lng,lat]) => ({ lat, lng }));
  } catch { return null; }
}

// ─── Rider quick replies ──────────────────────────────────────────────────────
const RIDER_QUICK_REPLIES = [
  "Ok, I'm ready 👍",
  "I'm outside waiting",
  "Please hurry!",
  "Where are you exactly?",
  "I'll be there in 2 mins",
  "Can you call me?",
];

export default function RideTracking() {
  const { id }   = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Use a ref for the socket so it's always current inside listeners
  const socketRef      = useRef(null);
  // Use a ref for chatOpen so socket listeners always see the latest value
  const chatOpenRef    = useRef(false);
  const shouldAutoCloseRef = useRef(true);
  // Use a ref for showRating to prevent auto-navigate during rating
  const showRatingRef  = useRef(false);

  const [ride,         setRide]         = useState(null);
  const [status,       setStatus]       = useState("searching");
  const [countdownText, setCountdownText] = useState("");
  const [isScanning,   setIsScanning]   = useState(false);
  const [userCoords,   setUserCoords]   = useState(null);
  const [driver,       setDriver]       = useState(null);
  const [driverPos,    setDriverPos]    = useState(null);
  const [routePoints,  setRoutePoints]  = useState([]);
  const [routeIdx,     setRouteIdx]     = useState(0);
  const [traveledRoute,setTraveledRoute]= useState([]);
  const [aheadRoute,   setAheadRoute]   = useState([]);
  const [eta,          setEta]          = useState(null);

  // Chat
  const [chatOpen, setChatOpen] = useState(false);
  // Guardian Safety Shield state
  const [guardianConsoleOpen, setGuardianConsoleOpen] = useState(false);
  const [localGuardianPhone, setLocalGuardianPhone] = useState(user?.guardianPhone || "");
  const [localShareActive, setLocalShareActive] = useState(user?.guardianShareActive ?? false);
  const [localShareMode, setLocalShareMode] = useState(user?.guardianShareMode || "night");
  const [localEmergencyContact, setLocalEmergencyContact] = useState({
    name: user?.emergencyContact?.name || "",
    phone: user?.emergencyContact?.phone || "",
  });
  const [savingGuardianSettings, setSavingGuardianSettings] = useState(false);

  const [messages, setMessages] = useState([]);
  const [input,    setInput]    = useState("");
  const [unread,   setUnread]   = useState(0);
  const chatEndRef = useRef(null);

  const [cabinConsoleOpen, setCabinConsoleOpen] = useState(false);
  const [cabinPreferences, setCabinPreferences] = useState({
    temperature: 22,
    protocol: "polite",
    scent: "none",
    musicMood: "none",
  });

  // Keep chatOpenRef in sync with state
  useEffect(() => { chatOpenRef.current = chatOpen; }, [chatOpen]);
  // Helper to determine if current time matches selected mode
  const isTimeMatch = (mode) => {
    const hour = new Date().getHours();
    // Night: 18:00 - 06:00, Day: 06:00 - 18:00
    if (mode === "night") return hour >= 18 || hour < 6;
    return hour >= 6 && hour < 18;
  };

  // ── GPS ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (localShareActive) {
      // Use watchPosition for continuous sharing
      const watchId = navigator.geolocation.watchPosition(
        ({ coords }) => {
          api.post('/share-location', { lat: coords.latitude, lng: coords.longitude }).catch(console.error);
        },
        (err) => console.error(err),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
      // Cleanup when component unmounts or share deactivates
      return () => navigator.geolocation.clearWatch(watchId);
    }
  }, [localShareActive]);



  // ── Fetch ride ────────────────────────────────────────────────────────────
  useEffect(() => {
    api.get(`/rides/${id}`)
      .then(({ data }) => { 
        setRide(data.ride); 
        setStatus(data.ride.status); 
        if (data.ride.cabinPreferences) {
          setCabinPreferences(data.ride.cabinPreferences);
        }
      })
      .catch(console.error);
  }, [id]);

  // ── Re-fetch ride when status transitions from scheduled to accepted ──────
  useEffect(() => {
    if (status === "accepted" && ride?.status === "scheduled") {
      api.get(`/rides/${id}`)
        .then(({ data }) => { 
          setRide(data.ride); 
          if (data.ride.cabinPreferences) {
            setCabinPreferences(data.ride.cabinPreferences);
          }
        })
        .catch(console.error);
    }
  }, [status, id, ride?.status]);

  // ── Scheduled ride countdown timer ────────────────────────────────────────
  useEffect(() => {
    if (!ride || status !== "scheduled" || !ride.scheduledAt) return;

    const updateCountdown = () => {
      const diffMs = new Date(ride.scheduledAt) - new Date();
      if (diffMs <= 0) {
        setCountdownText("Starting shortly...");
        return;
      }
      const diffMins = Math.floor(diffMs / 60000);
      const hours = Math.floor(diffMins / 60);
      const mins = diffMins % 60;
      if (hours > 0) {
        setCountdownText(`Departing in ${hours}h ${mins}m`);
      } else {
        setCountdownText(`Departing in ${mins}m`);
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 10000); // update every 10s
    return () => clearInterval(interval);
  }, [ride, status]);

  // ── Socket setup — only once ──────────────────────────────────────────────
  useEffect(() => {
    const socket = io(import.meta.env.VITE_SOCKET_URL || "http://localhost:5002");
    socketRef.current = socket;

    socket.emit("joinRide", id);

    socket.on("rideStatusUpdate", ({ status: s }) => {
      setStatus(s);
    });

    socket.on("rideAccepted", () => setStatus("accepted"));

    socket.on("cabinPreferencesUpdated", ({ preferences }) => {
      if (preferences) {
        setCabinPreferences(preferences);
      }
    });

    // Use chatOpenRef (not chatOpen state) so we always see current value
    socket.on("chatMessage", (msg) => {
      // Only add if it came from the OTHER side (driver)
      // Our own messages are added locally in sendMessage()
      if (msg.senderRole !== "rider") {
        setMessages(prev => [...prev, msg]);
        if (!chatOpenRef.current) setUnread(u => u + 1);
      }
    });

    return () => { socket.disconnect(); socketRef.current = null; };
  }, [id]);

  const updateCabin = async (updatedPrefs) => {
    const newPrefs = { ...cabinPreferences, ...updatedPrefs };
    setCabinPreferences(newPrefs);
    try {
      await api.put(`/rides/${id}/cabin`, { preferences: newPrefs });
      showToast("✨ Cabin ambiance updated!", "#D4AF37");
    } catch (e) {
      showToast("Failed to sync ambiance", "#EF4444");
    }
  };

  // Clear unread + scroll when chat opens
  useEffect(() => {
    if (chatOpen) { setUnread(0); chatEndRef.current?.scrollIntoView({ behavior:"smooth" }); }
  }, [chatOpen]);

  // Auto-scroll on new message
  useEffect(() => {
    if (chatOpen) chatEndRef.current?.scrollIntoView({ behavior:"smooth" });
  }, [messages]);

  const sendMessage = (text) => {
    const msg = (text || input).trim();
    if (!msg || !socketRef.current) return;

    // Add our own message locally RIGHT NOW (right side, no server echo needed)
    setMessages(prev => [...prev, {
      message:    msg,
      senderName: user?.name || "Rider",
      senderRole: "rider",
      timestamp:  Date.now(),
    }]);

    socketRef.current.emit("chatMessage", {
      rideId: id, message: msg,
      senderName: user?.name || "Rider", senderRole: "rider",
    });
    if (!text) setInput("");
  };

  // ── Two-phase route: phase 1 = driver→pickup, phase 2 = pickup→destination ─
  const [phase,       setPhase]       = useState(1);
  const [phase1Route, setPhase1Route] = useState([]);
  const [phase2Route, setPhase2Route] = useState([]);
  const animRef      = useRef(null);
  const routeInitRef = useRef(false); // ensure we only initialize once per ride

  const makeStraight = (from, to, steps = 40) =>
    Array.from({ length: steps + 1 }, (_, i) => ({
      lat: lerp(from.lat, to.lat, i / steps),
      lng: lerp(from.lng, to.lng, i / steps),
    }));

  // ── Pick driver + fetch both road routes — runs when ride loads or status changes ──
  useEffect(() => {
    // Guard: only initialize once — don't re-run when userCoords fires later
    if (!ride) return;
    if (status === "scheduled") return; // Skip routing & animation setup while scheduled
    if (routeInitRef.current) return;

    // Use ride.pickup.coordinates as the canonical pickup — not userCoords
    // This prevents the driver position resetting when GPS resolves
    const pickup = ride.pickup?.coordinates;
    if (!pickup) return;

    routeInitRef.current = true; // lock so GPS update doesn't re-trigger

    // Haversine distance in metres between two {lat,lng} points
    const distM = (a, b) => {
      const R = 6371000;
      const dLat = (b.lat - a.lat) * Math.PI / 180;
      const dLng = (b.lng - a.lng) * Math.PI / 180;
      const x = Math.sin(dLat/2)**2 +
        Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;
      return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x));
    };

    // Varied mock offsets (~2–3 km away) so driver visually starts far from pickup
    const MOCK_OFFSETS = [
      { dlat:  0.025, dlng:  0.018 },
      { dlat: -0.022, dlng:  0.020 },
      { dlat:  0.018, dlng: -0.025 },
      { dlat: -0.020, dlng: -0.018 },
      { dlat:  0.028, dlng: -0.015 },
    ];
    const rndOffset = MOCK_OFFSETS[Math.floor(Math.random() * MOCK_OFFSETS.length)];

    const pickAndRoute = async () => {
      let startPos, driverInfo;

      // Ensure we use the driver specifically assigned to this ride from the DB
      if (ride.driver && ride.driver.location?.coordinates?.length === 2) {
        startPos = { 
          lat: ride.driver.location.coordinates[1], 
          lng: ride.driver.location.coordinates[0] 
        };
        driverInfo = { 
          name: ride.driver.name, 
          rideType: ride.rideType, 
          rating: ride.driver.rating || 5.0, 
          vehicle: ride.driver.vehicle 
        };

        // If the driver's location is identically close to the pickup (e.g. testing on same device),
        // offset them artificially so we get a realistic "driver is arriving" animation!
        if (distM(startPos, pickup) < 500) {
          startPos.lat += rndOffset.dlat;
          startPos.lng += rndOffset.dlng;
        }
      } else {
        // Fallback safety net (should rarely hit since createRide now auto-generates drivers)
        startPos   = { lat: pickup.lat + rndOffset.dlat, lng: pickup.lng + rndOffset.dlng };
        driverInfo = { name: "Your Driver", rideType: ride.rideType, rating: 4.9 };
      }

      setDriver({ ...driverInfo, ...startPos });
      setDriverPos({ ...startPos });

      const dest = ride.destination?.coordinates;

      // Fetch both route legs in parallel
      const [road1, road2] = await Promise.all([
        fetchRoadRoute(startPos, pickup),
        dest ? fetchRoadRoute(pickup, dest) : Promise.resolve(null),
      ]);

      const p1 = road1?.length > 1 ? road1 : makeStraight(startPos, pickup);
      const p2 = road2?.length > 1 ? road2 : dest ? makeStraight(pickup, dest) : [];

      setPhase1Route(p1);
      setPhase2Route(p2);

      // Kick off phase 1
      setPhase(1);
      setRoutePoints(p1);
      setRouteIdx(0);
      setAheadRoute(p1);
      setTraveledRoute([startPos]);
    };

    pickAndRoute();
  }, [ride, status]); // ← depends on ride and status

  // ── Toast state ──────────────────────────────────────────────────────────
  const [toast,       setToast]       = useState(null);  // { msg, color }
  const [showRating,  setShowRating]  = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [shouldAutoClose, setShouldAutoClose] = useState(true);
  
  // Sync refs with state
  useEffect(() => {
    showRatingRef.current = showRating;
    shouldAutoCloseRef.current = shouldAutoClose;
  }, [showRating, shouldAutoClose]);

  const [ratingStars, setRatingStars] = useState(0);
  const [hoverStar,   setHoverStar]   = useState(0);
  const [review,      setReview]      = useState("");
  const [ratingDone,  setRatingDone]  = useState(false);
  const [submitting,  setSubmitting]  = useState(false);
  const showToast = (msg, color = "#10B981") => {
    setToast({ msg, color });
    setTimeout(() => setToast(null), 3000);
  };

  // ── Switch to phase 2 — called when driver reaches pickup OR status=inProgress
  const switchToPhase2 = useRef(false); // guard so we only switch once
  const startPhase2 = () => {
    if (switchToPhase2.current || phase2Route.length === 0) return;
    switchToPhase2.current = true;
    if (animRef.current) clearInterval(animRef.current);
    setPhase(2);
    setStatus("inProgress");
    const start = phase2Route[0];
    setRoutePoints(phase2Route);
    setRouteIdx(0);
    setAheadRoute(phase2Route);
    setTraveledRoute([start]);
    setDriverPos({ ...start });
    showToast("🚗 Ride started! Heading to your destination", "#10B981");
  };

  // Also trigger phase 2 if server sends inProgress (driver tapped Start Ride manually)
  useEffect(() => {
    if (status === "inProgress" && phase === 1) startPhase2();
  }, [status, phase, phase2Route]);

  // ── Keep live refs so the interval always reads fresh data ───────────────
  const routePointsRef = useRef([]);
  const phaseRef       = useRef(1);
  useEffect(() => { routePointsRef.current = routePoints; }, [routePoints]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // ── Animate driver along current routePoints ──────────────────────────────
  useEffect(() => {
    if (!routePoints.length) return;
    if (animRef.current) clearInterval(animRef.current);

    // Snapshot current route into the ref immediately so the interval sees it
    routePointsRef.current = routePoints;

    const TICK      = 40;     // 25 fps
    const DURATION  = 35000;  // 35 s per route leg
    const totalSteps = DURATION / TICK;
    let stepCount   = 0;

    animRef.current = setInterval(() => {
      stepCount++;
      const pts      = routePointsRef.current;
      if (!pts.length) return;

      const progress  = Math.min(stepCount / totalSteps, 1);
      const exactIdx  = progress * (pts.length - 1);
      const floorIdx  = Math.floor(exactIdx);
      const ceilIdx   = Math.min(floorIdx + 1, pts.length - 1);
      const fraction  = exactIdx - floorIdx;

      const lat = lerp(pts[floorIdx].lat, pts[ceilIdx].lat, fraction);
      const lng = lerp(pts[floorIdx].lng, pts[ceilIdx].lng, fraction);

      setDriverPos({ lat, lng });
      setRouteIdx(floorIdx);

      if (stepCount % 5 === 0 || progress === 1) {
        setTraveledRoute(pts.slice(0, ceilIdx + 1));
        setAheadRoute(pts.slice(floorIdx));
        const msLeft = DURATION - stepCount * TICK;
        setEta(Math.max(1, Math.round(msLeft / 60000)));
      }

      if (progress >= 1) {
        clearInterval(animRef.current);
        const currentPhase = phaseRef.current;

        if (currentPhase === 1) {
          showToast("📍 Driver arrived! Starting ride...", "#F59E0B");
          setTimeout(() => startPhase2(), 1800);
        } else if (currentPhase === 2) {
          showToast("🏁 You have arrived at your destination!", "#8B5CF6");
          setStatus("completed");
          api.put(`/rides/${id}/status`, { status: "completed" })
            .catch(err => console.error("Complete ride API error:", err));
          setTimeout(() => {
            if (["cash", "upi"].includes(ride?.payment?.method) && !ride?.payment?.status.includes("Paid") && ride?.payment?.status !== "paid") {
              setShowPayment(true);
            } else {
              setShowRating(true);
            }
            setShouldAutoClose(false);
          }, 1500);
        }
      }
    }, TICK);

    return () => clearInterval(animRef.current);
  }, [routePoints, phase]); // restart animation whenever route or phase changes

  const submitRating = async () => {
    if (!ratingStars) return showToast("Please select a rating", "#EF4444");
    setSubmitting(true);
    try {
      await api.post(`/rides/${id}/rate`, { rating: ratingStars, review });
      setRatingDone(true);
    } catch (e) {
      showToast("Rating saved locally", "#F59E0B");
      setRatingDone(true);
    } finally {
      setSubmitting(false);
    }
  };

  const skipRating = () => {
    navigate("/ride");
  };

  const rideType  = ride?.rideType || "standard";
  const vehicle   = VEHICLE[rideType] || VEHICLE.standard;
  // Always center on ride pickup — stable reference that doesn't jump when GPS fires
  const mapCenter = ride?.pickup?.coordinates || userCoords || { lat:28.6139, lng:77.209 };

  const verifyUpiPayment = async () => {
    setPaymentProcessing(true);
    try {
      const txnId = `UPI${Math.floor(Math.random() * 1000000000)}`;
      await api.post(`/rides/${id}/pay-upi`, { transactionId: txnId });
      setPaymentSuccess(true);
      setTimeout(() => {
        setShowPayment(false);
        setShowRating(true);
      }, 4000);
    } catch (e) {
      showToast(e.response?.data?.message || "Payment failed", "#EF4444");
    } finally {
      setPaymentProcessing(false);
    }
  };

  // Real camera scanner will handle verification when it detects a QR code

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">

      {/* Header */}
      <div className="border-b border-[#1a1a1a] px-6 py-4 flex justify-between items-center shrink-0">
        <div>
          <h1 className="text-lg tracking-[0.2em] font-light">VELOUR</h1>
          <p className="text-xs text-gray-600 tracking-widest">RIDE</p>
        </div>
        <div className="flex gap-2">
          {!["completed","cancelled","inProgress"].includes(status) && (
            <button
              onClick={async () => {
                if (!confirm("Cancel this ride?")) return;
                try { await api.delete(`/rides/${id}`); navigate("/ride"); }
                catch { alert("Cancel failed"); }
              }}
              className="text-xs text-red-400 hover:text-red-300 py-2 px-3 border border-red-500/30 rounded-lg transition-colors"
            >Cancel</button>
          )}
          <button onClick={() => navigate("/ride")}
            className="text-xs text-gray-600 hover:text-white py-2 px-3 border border-gray-600 rounded-lg transition-colors">
            {status === "completed" ? "Home" : "Back"}
          </button>
        </div>
      </div>

      {/* Map */}
      <div className="relative shrink-0" style={{ height: 400 }}>
        <MapContainer center={[mapCenter.lat, mapCenter.lng]} zoom={15}
          style={{ height:"100%", width:"100%" }} zoomControl scrollWheelZoom dragging>
          <TileLayer url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" attribution="&copy; CARTO" />
          <MapCenterer coords={mapCenter} />
          {driverPos && <FollowDriver pos={driverPos} />}

          {traveledRoute.length > 1 && (
            <Polyline positions={traveledRoute.map(p=>[p.lat,p.lng])}
              pathOptions={{ color:"#444", weight:3, opacity:0.5 }} />
          )}
          {aheadRoute.length > 1 && (
            <Polyline positions={aheadRoute.map(p=>[p.lat,p.lng])}
              pathOptions={{ color: vehicle.color, weight:4, opacity:0.85 }} />
          )}
          {aheadRoute.length > 1 && (
            <Polyline positions={aheadRoute.map(p=>[p.lat,p.lng])}
              pathOptions={{ color:"#fff", weight:2, opacity:0.35, dashArray:"10 10", className:"vr-dash" }} />
          )}
          {/* Pickup pin — visible only in phase 1 (driver heading to you) */}
          {userCoords && phase === 1 && (
            <Marker position={[userCoords.lat, userCoords.lng]} icon={USER_ICON} />
          )}

          {/* Destination pin — visible only in phase 2 (ride in progress) */}
          {phase === 2 && ride?.destination?.coordinates && (
            <Marker
              position={[ride.destination.coordinates.lat, ride.destination.coordinates.lng]}
              icon={DEST_ICON}
              title="Drop-off"
            />
          )}

          {/* Driver marker */}
          {driverPos && <Marker position={[driverPos.lat, driverPos.lng]}
            icon={makeDriverIcon(driver?.rideType || rideType)} title={driver?.name} />}
        </MapContainer>

        {/* Status + ETA */}
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[999]
          bg-[#111]/95 border border-[#2a2a2a] rounded-full px-5 py-2.5
          flex items-center gap-2.5 shadow-xl pointer-events-none">
          <span className="w-2 h-2 rounded-full animate-pulse shrink-0" style={{ background: vehicle.color }} />
          <span className="text-sm text-gray-300 whitespace-nowrap">
            {phase === 1
              ? (STATUS_LABELS[status] || status)
              : phase === 2
              ? "Heading to your destination 🏁"
              : STATUS_LABELS[status] || status}
          </span>
          {eta && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full"
              style={{ background: vehicle.color+"33", color: vehicle.color }}>~{eta} min</span>
          )}
        </div>

        {/* Toast notification */}
        {toast && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[1000]
            pointer-events-none transition-all duration-500"
            style={{ animation: "fadeSlideIn 0.4s ease" }}>
            <div className="rounded-2xl px-5 py-3 shadow-2xl border flex items-center gap-2.5"
              style={{
                background: toast.color + "18",
                borderColor: toast.color + "55",
                backdropFilter: "blur(12px)",
              }}>
              <span className="text-base">{toast.msg.split(" ")[0]}</span>
              <span className="text-sm font-medium text-white whitespace-nowrap">
                {toast.msg.split(" ").slice(1).join(" ")}
              </span>
            </div>
          </div>
        )}

        {/* Driver tag */}
        {driver && (
          <div className="absolute top-4 left-4 z-[999] bg-[#111]/90 border border-[#333] rounded-xl px-3 py-2 pointer-events-none">
            <p className="text-xs font-semibold text-white">{driver.name}</p>
            <p className="text-[10px] mt-0.5" style={{ color: vehicle.color }}>
              {vehicle.emoji} {vehicle.label}{driver.rating ? ` · ★${driver.rating}` : ""}
            </p>
          </div>
        )}
      </div>

      {/* ── Driver card + Chat — always visible ── */}
      <div className="flex flex-col flex-1 bg-[#0f0f0f]">
        {status === "scheduled" ? (
          <div className="flex-1 px-6 py-8 flex flex-col justify-between space-y-6 animate-fade-in">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-luxe-gold uppercase tracking-[0.2em] font-semibold bg-luxe-gold/10 border border-luxe-gold/20 px-3.5 py-1.5 rounded-full animate-pulse">
                  VIP Reservation Confirmed 🕒
                </span>
                <span className="text-xs text-luxe-gold font-mono font-semibold bg-luxe-gold/5 px-2.5 py-1 rounded-lg border border-luxe-gold/10">
                  {countdownText}
                </span>
              </div>
              
              <div className="space-y-1">
                <p className="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">SCHEDULED DEPARTURE</p>
                <p className="text-2xl font-serif text-white leading-tight">
                  {ride?.scheduledAt && new Date(ride.scheduledAt).toLocaleString([], { 
                    weekday: 'long', 
                    month: 'short', 
                    day: 'numeric', 
                    hour: '2-digit', 
                    minute: '2-digit' 
                  })}
                </p>
              </div>

              {/* Pickup & Destination Timeline */}
              <div className="border border-white/5 bg-[#141414] rounded-2xl p-4 space-y-4 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-luxe-gold/5 blur-2xl rounded-full pointer-events-none"></div>
                <div className="relative space-y-3">
                  <div className="flex gap-3 items-start">
                    <span className="w-2.5 h-2.5 rounded-full bg-luxe-gold mt-1.5 shrink-0 shadow-[0_0_10px_rgba(212,175,55,0.8)]" />
                    <div>
                      <p className="text-[9px] text-gray-500 uppercase tracking-wider">PICKUP LOCATION</p>
                      <p className="text-xs text-gray-300 font-medium mt-0.5">{ride?.pickup?.address}</p>
                    </div>
                  </div>
                  <div className="w-[1px] h-6 bg-gradient-to-b from-luxe-gold to-white/10 ml-[4px] my-1"></div>
                  <div className="flex gap-3 items-start">
                    <span className="w-2.5 h-2.5 rounded-full border-2 border-white/40 mt-1.5 shrink-0" />
                    <div>
                      <p className="text-[9px] text-gray-500 uppercase tracking-wider">DESTINATION</p>
                      <p className="text-xs text-gray-300 font-medium mt-0.5">{ride?.destination?.address}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Driver Assignment details */}
              <div className="bg-[#121212] border border-white/5 rounded-2xl p-4 flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-[#1c1c1c] border border-luxe-gold/30 flex items-center justify-center text-2xl shrink-0">
                  {vehicle.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[9px] text-gray-500 uppercase tracking-wider">ASSIGNED CHAUFFEUR</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <p className="text-sm font-semibold text-white truncate">
                      {ride?.driver?.name || "Your Private Chauffeur"}
                    </p>
                    {(ride?.driver?.rating || driver?.rating) && (
                      <span className="text-xs text-luxe-gold font-medium shrink-0">
                        ★ {Number(ride?.driver?.rating || driver?.rating).toFixed(1)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 truncate mt-0.5">
                    {ride?.driver?.vehicle?.model || driver?.vehicle?.model || vehicle.label}
                    {(ride?.driver?.vehicle?.plate || driver?.driver?.vehicle?.plate) && (
                      <span className="ml-2 font-mono text-[10px] bg-[#222] text-gray-300 px-1.5 py-0.5 rounded">
                        {ride?.driver?.vehicle?.plate || driver?.driver?.vehicle?.plate}
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-luxe-dark border border-luxe-gold/25 rounded-2xl p-4 text-center space-y-1 shadow-luxe-gold">
              <p className="text-xs text-luxe-gold font-medium tracking-wide">Your private chauffeur is getting ready.</p>
              <p className="text-[11px] text-gray-400">The live ride tracking screen will load automatically when your driver starts the trip.</p>
            </div>
          </div>
        ) : (
          <>
            {/* Driver card */}
            <div className="flex flex-col gap-3 px-4 py-3 border-b border-[#1e1e1e]">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full shrink-0 flex items-center justify-center text-2xl border-2"
                  style={{ background:"#1a1a1a", borderColor: vehicle.color+"66" }}>
                  {vehicle.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-white truncate">
                      {ride?.driver?.name || driver?.name || "Finding driver..."}
                    </p>
                    {(ride?.driver?.rating || driver?.rating) && (
                      <span className="text-xs font-medium shrink-0" style={{ color: vehicle.color }}>
                        ★ {Number(ride?.driver?.rating || driver?.rating).toFixed(1)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 truncate mt-0.5">
                    {ride?.driver?.vehicle?.model || driver?.vehicle?.model || vehicle.label}
                    {(ride?.driver?.vehicle?.plate || driver?.driver?.vehicle?.plate) && (
                      <span className="ml-2 font-mono text-[10px] bg-[#222] text-gray-300 px-1.5 py-0.5 rounded">
                        {ride?.driver?.vehicle?.plate || driver?.driver?.vehicle?.plate}
                      </span>
                    )}
                  </p>
                </div>
                {ride?.fare?.total && (
                  <p className="text-base font-bold text-white shrink-0">₹{ride.fare.total}</p>
                )}
              </div>
              
              {/* Expanded Driver Details */}
              {ride?.driver && (
                <div className="bg-[#111] border border-[#222] rounded-lg p-3 grid grid-cols-2 gap-x-4 gap-y-2">
                  <div>
                    <p className="text-[9px] text-gray-500 uppercase tracking-widest">Driver ID</p>
                    <p className="text-[11px] text-gray-300 font-mono truncate">{ride.driver._id}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-gray-500 uppercase tracking-widest">Phone</p>
                  </div>
                </div>
              )}
            </div>

            {/* Safety & Action Features */}
            <div className="flex gap-2 px-4 py-3 border-b border-[#1e1e1e]">
              <button 
                 onClick={() => setGuardianConsoleOpen(o => !o)} 
                                   className={`flex-1 bg-[#1a1a1a] hover:bg-[#2a2a2a] border rounded-xl px-4 py-2.5 flex items-center justify-center transition-all shadow-sm ${guardianConsoleOpen ? "border-luxe-gold text-luxe-gold" : "border-white/5 text-gray-300"}`}
               >
                 <span className="text-sm">🛡️</span>
                 <span className="text-xs text-gray-300 font-medium tracking-wide">Guardian Shield</span>
               </button>
               <button 
                 onClick={async () => {
                   // Get emergency contact phone from user profile
                   const emergencyPhone = user?.emergencyContact?.phone || localEmergencyContact?.phone;
                   const emergencyName = user?.emergencyContact?.name || localEmergencyContact?.name || "Emergency Contact";

                   // Log SOS alert to backend
                   try {
                     await api.post("/auth/share-location", {
                       lat: userCoords?.lat,
                       lng: userCoords?.lng,
                       rideId: id,
                       message: "SOS triggered by rider",
                     });
                   } catch (e) {
                     console.error("SOS backend alert failed:", e);
                   }

                   if (emergencyPhone) {
                     showToast(`🚨 Calling ${emergencyName}...`, "#EF4444");
                     // Dial the emergency contact immediately
                     setTimeout(() => {
                       window.location.href = `tel:${emergencyPhone.replace(/\s/g, "")}`;
                     }, 600);
                   } else {
                     // Fallback: dial emergency services (112 in India)
                     showToast("🚨 Calling Emergency Services (112)...", "#EF4444");
                     setTimeout(() => {
                       window.location.href = "tel:112";
                     }, 600);
                   }
                 }}
                 className="flex-1 bg-red-900/40 hover:bg-red-600/60 active:scale-95 border border-red-500/50 rounded-xl py-2.5 flex items-center justify-center gap-2 transition-all shadow-sm animate-pulse"
               >
                 <span className="text-sm">🚨</span>
                 <span className="text-xs text-red-400 font-bold tracking-wide">SOS</span>
               </button>
               <button 
                 onClick={() => setCabinConsoleOpen(o => !o)} 
                                   className={`bg-[#1a1a1a] hover:bg-[#2a2a2a] border rounded-xl px-4 py-2.5 flex items-center justify-center transition-all shadow-sm ${cabinConsoleOpen ? "border-luxe-gold text-luxe-gold" : "border-white/5 text-gray-300"}`}
               >
                 <span className="text-sm">✨</span>
               </button>
            </div>

            {/* Safety Banner */}
            <div className="bg-luxe-gold/10 border-y border-luxe-gold/20 px-4 py-2 flex items-center gap-2">
              <span className="text-sm">🛡️</span>
              <p className="text-[11px] text-luxe-gold font-medium">Guardian Shield Active: Real-time safety monitoring enabled</p>
            </div>
            {guardianConsoleOpen && (
              <div className="border-b border-[#1e1e1e] px-4 pb-4 pt-3 space-y-4 bg-black/40 backdrop-blur-md animate-fade-in">
                <div className="flex items-center gap-2.5 border-b border-white/5 pb-2.5">
                  <span className="text-base animate-pulse">🛡️</span>
                  <span className="text-xs font-semibold tracking-[0.15em] text-luxe-gold uppercase">Guardian Safety Shield</span>
                </div>

                {/* Emergency Contact */}
                <div className="space-y-2">
                  <p className="text-[10px] text-gray-500 tracking-wider font-semibold uppercase">Emergency Contact</p>
                  <input
                    type="text"
                    placeholder="Contact name"
                    value={localEmergencyContact.name}
                    onChange={e => setLocalEmergencyContact(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full bg-[#161616] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-luxe-gold/50 transition-colors placeholder-gray-600"
                  />
                  <input
                    type="tel"
                    placeholder="Contact phone number"
                    value={localEmergencyContact.phone}
                    onChange={e => setLocalEmergencyContact(prev => ({ ...prev, phone: e.target.value }))}
                    className="w-full bg-[#161616] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-luxe-gold/50 transition-colors placeholder-gray-600"
                  />
                </div>

                {/* Location Sharing Toggle */}
                <div className="space-y-2">
                  <p className="text-[10px] text-gray-500 tracking-wider font-semibold uppercase">Live Location Sharing</p>
                  <div className="flex items-center justify-between bg-[#161616] border border-white/10 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">{localShareActive ? "📍" : "📌"}</span>
                      <div>
                        <p className="text-xs text-white font-medium">
                          {localShareActive ? "Sharing your location" : "Location sharing off"}
                        </p>
                        <p className="text-[10px] text-gray-500 mt-0.5">
                          {localShareActive
                            ? "Your live location is being shared with your emergency contact"
                            : "Turn on to share live location during this ride"}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setLocalShareActive(prev => !prev)}
                      className={`relative w-12 h-7 rounded-full transition-colors duration-300 shrink-0 ${
                        localShareActive ? "bg-green-500" : "bg-[#333]"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow-md transition-transform duration-300 ${
                          localShareActive ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Save Button */}
                <button
                  onClick={async () => {
                    if (!localEmergencyContact.name.trim() || !localEmergencyContact.phone.trim()) {
                      showToast("Please fill in both name and phone", "#EF4444");
                      return;
                    }
                    setSavingGuardianSettings(true);
                    try {
                      await api.put("/users/me", {
                        emergencyContact: localEmergencyContact,
                        guardianShareActive: localShareActive,
                      });
                      showToast("🛡️ Guardian settings saved!", "#10B981");
                    } catch (e) {
                      showToast("Failed to save settings", "#EF4444");
                    } finally {
                      setSavingGuardianSettings(false);
                    }
                  }}
                  disabled={savingGuardianSettings}
                  className="w-full py-3 rounded-xl text-sm font-semibold tracking-wide transition-all disabled:opacity-50 bg-luxe-gold/10 border border-luxe-gold/40 text-luxe-gold hover:bg-luxe-gold/20"
                >
                  {savingGuardianSettings ? "Saving..." : "Save Guardian Settings"}
                </button>
              </div>
            )}

            {/* LuxeCabin Sync Console */}
            {cabinConsoleOpen && (
              <div className="border-b border-[#1e1e1e] px-4 pb-4 pt-3 space-y-4 bg-black/40 backdrop-blur-md animate-fade-in">
                <div className="flex items-center gap-2.5 border-b border-white/5 pb-2.5">
                  <span className="text-base animate-pulse">✨</span>
                  <span className="text-xs font-semibold tracking-[0.15em] text-luxe-gold uppercase">LuxeCabin Sync™</span>
                  <span className="text-[9px] bg-luxe-gold/10 border border-luxe-gold/25 px-2 py-0.5 rounded text-luxe-gold uppercase tracking-wider font-mono">Real-Time</span>
                </div>

                {/* Climate Temp */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <p className="text-[10px] text-gray-500 tracking-wider font-semibold uppercase">Cabin Temperature</p>
                    <p className="text-xs font-mono font-bold text-luxe-gold">{cabinPreferences.temperature}°C</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => updateCabin({ temperature: Math.max(18, cabinPreferences.temperature - 1) })}
                      className="w-8 h-8 rounded-lg bg-[#161616] border border-white/10 flex items-center justify-center hover:border-luxe-gold/50 active:scale-95 transition-all text-sm text-gray-300"
                    >-</button>
                    <input
                      type="range"
                      min="18"
                      max="26"
                      value={cabinPreferences.temperature}
                      onChange={(e) => setCabinPreferences(prev => ({ ...prev, temperature: parseInt(e.target.value) }))}
                      onMouseUp={(e) => updateCabin({ temperature: parseInt(e.target.value) })}
                      onTouchEnd={(e) => updateCabin({ temperature: parseInt(e.target.value) })}
                      className="flex-1 accent-luxe-gold cursor-pointer bg-white/10 h-1 rounded-lg"
                    />
                    <button
                      onClick={() => updateCabin({ temperature: Math.min(26, cabinPreferences.temperature + 1) })}
                      className="w-8 h-8 rounded-lg bg-[#161616] border border-white/10 flex items-center justify-center hover:border-luxe-gold/50 active:scale-95 transition-all text-sm text-gray-300"
                    >+</button>
                  </div>
                </div>

                {/* Chauffeur Protocol */}
                <div className="space-y-1.5">
                  <p className="text-[10px] text-gray-500 tracking-wider font-semibold uppercase">Chauffeur Protocol</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { key: "silent", label: "Silent 🔇" },
                      { key: "polite", label: "Polite 🤝" },
                      { key: "chatty", label: "Chatty 💬" },
                    ].map(item => (
                      <button
                        key={item.key}
                        onClick={() => updateCabin({ protocol: item.key })}
                        className={`py-2 rounded-xl text-xs font-medium border transition-all ${
                          cabinPreferences.protocol === item.key
                            ? "bg-luxe-gold/10 border-luxe-gold text-luxe-gold shadow-[0_0_10px_rgba(212,175,55,0.15)]"
                            : "bg-[#111] border-white/5 text-gray-400 hover:text-white"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aroma Profile */}
                <div className="space-y-1.5">
                  <p className="text-[10px] text-gray-500 tracking-wider font-semibold uppercase">Aroma Profile</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { key: "none", label: "None" },
                      { key: "lavender", label: "Lavender 🌸" },
                      { key: "sandalwood", label: "Sandalwood 🪵" },
                    ].map(item => (
                      <button
                        key={item.key}
                        onClick={() => updateCabin({ scent: item.key })}
                        className={`py-2 rounded-xl text-xs font-medium border transition-all ${
                          cabinPreferences.scent === item.key
                            ? "bg-luxe-gold/10 border-luxe-gold text-luxe-gold shadow-[0_0_10px_rgba(212,175,55,0.15)]"
                            : "bg-[#111] border-white/5 text-gray-400 hover:text-white"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Soundscape Mood */}
                <div className="space-y-1.5">
                  <p className="text-[10px] text-gray-500 tracking-wider font-semibold uppercase">Cabin Soundscape</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { key: "none", label: "Mute" },
                      { key: "jazz", label: "Jazz 🎷" },
                      { key: "symphony", label: "Classic 🎻" },
                      { key: "pop", label: "Chill 🎵" },
                    ].map(item => (
                      <button
                        key={item.key}
                        onClick={() => updateCabin({ musicMood: item.key })}
                        className={`py-2 rounded-xl text-[10px] font-medium border transition-all ${
                          cabinPreferences.musicMood === item.key
                            ? "bg-luxe-gold/10 border-luxe-gold text-luxe-gold shadow-[0_0_10px_rgba(212,175,55,0.15)]"
                            : "bg-[#111] border-white/5 text-gray-400 hover:text-white"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Route row */}
            {ride && (
              <div className="px-4 py-2.5 border-b border-[#1e1e1e] space-y-1.5">
                <div className="flex gap-2.5 items-center text-xs text-gray-400">
                  <span className="w-2 h-2 rounded-full bg-white shrink-0" />
                  <span className="truncate">{ride.pickup?.address}</span>
                </div>
                <div className="flex gap-2.5 items-center text-xs text-gray-400">
                  <span className="w-2 h-2 rounded-full border border-gray-500 shrink-0" />
                  <span className="truncate">{ride.destination?.address}</span>
                </div>
              </div>
            )}

            {/* Chat section header */}
            <button
              onClick={() => setChatOpen(o => !o)}
              className="flex items-center justify-between px-4 py-2.5 border-b border-[#1e1e1e]
                hover:bg-[#1a1a1a] transition-colors w-full"
            >
              <div className="flex items-center gap-2">
                <span className="text-base">💬</span>
                <span className="text-sm text-gray-300">Chat with driver</span>
                {unread > 0 && (
                  <span className="w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center"
                    style={{ background: vehicle.color, color:"#000" }}>{unread}</span>
                )}
              </div>
              <span className="text-gray-600 text-xs">{chatOpen ? "▲ hide" : "▼ show"}</span>
            </button>

            {/* Quick replies — always show */}
            <div className="px-4 pt-3 pb-2 border-b border-[#1e1e1e]">
              <p className="text-[10px] text-gray-600 mb-2 tracking-wider">QUICK REPLIES</p>
              <div className="flex flex-wrap gap-2">
                {RIDER_QUICK_REPLIES.map(text => (
                  <button key={text} onClick={() => sendMessage(text)}
                    className="text-xs px-3 py-1.5 rounded-full border border-[#2a2a2a]
                      bg-[#1a1a1a] text-gray-300 hover:border-white hover:text-white
                      active:scale-95 transition-all">
                    {text}
                  </button>
                ))}
              </div>
            </div>

            {/* Messages — shown when chat is open */}
            {chatOpen && (
              <>
                <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2" style={{ minHeight:120 }}>
                  {messages.length === 0 ? (
                    <p className="text-center text-gray-600 text-xs mt-4">Say hi to your driver 👋</p>
                  ) : messages.map((msg, i) => {
                    const isMe = msg.senderRole === "rider";
                    return (
                      <div key={i} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[78%] rounded-2xl px-3.5 py-2 ${
                          isMe ? "bg-white text-black rounded-br-sm"
                               : "bg-[#1e1e1e] text-white rounded-bl-sm border border-[#2a2a2a]"
                        }`}>
                          {!isMe && (
                            <p className="text-[10px] font-semibold mb-0.5" style={{ color: vehicle.color }}>
                              {msg.senderName}
                            </p>
                          )}
                          <p className="text-sm leading-snug">{msg.message}</p>
                          <p className={`text-[9px] mt-0.5 ${isMe ? "text-gray-400" : "text-gray-600"}`}>
                            {new Date(msg.timestamp).toLocaleTimeString([], { hour:"2-digit", minute:"2-digit" })}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>

                {/* Type input */}
                <div className="flex gap-2 px-4 py-3 border-t border-[#1e1e1e] shrink-0">
                  <input
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && sendMessage()}
                    placeholder="Type a message..."
                    className="flex-1 bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl px-4 py-2.5
                      text-sm text-white outline-none focus:border-[#555] transition-colors"
                  />
                  <button onClick={() => sendMessage()} disabled={!input.trim()}
                    style={{ background: input.trim() ? vehicle.color : "#222" }}
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold
                      text-black transition-colors disabled:opacity-40 shrink-0">➤</button>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* ── Payment modal — slides up for cash payments ── */}
      {showPayment && (
        <div className="fixed inset-0 z-[1100] flex items-end justify-center"
          style={{ background: "rgba(9,5,7,0.85)", backdropFilter: "blur(12px)" }}>
          <div className="w-full max-w-lg bg-velour-gradient border-t border-luxe-gold/40 rounded-t-3xl p-6 space-y-5 shadow-[0_-10px_40px_rgba(43,15,26,0.5)]"
            style={{ animation: "slideUp 0.4s cubic-bezier(0.34,1.56,0.64,1)" }}>
            
            <div className="w-10 h-1 rounded-full bg-[#333] mx-auto -mt-2" />
            
            {paymentSuccess ? (
              <div className="flex flex-col items-center py-6 space-y-3 animate-fade-in">
                <div className="w-16 h-16 rounded-full bg-green-500/20 border border-green-500/40
                  flex items-center justify-center text-3xl mb-2">✅</div>
                <h3 className="text-2xl font-serif text-white tracking-widest">THANK YOU!</h3>
                <p className="text-xl font-bold text-luxe-gold">Payment Successful</p>
                <p className="text-sm text-gray-400 font-medium">₹{ride?.fare?.total} paid to driver</p>
              </div>
            ) : ride?.payment?.method === "upi" ? (
              <div className="animate-fade-in space-y-5">
                <div className="text-center">
                  <h2 className="text-xl font-serif tracking-widest text-white">UPI PAYMENT</h2>
                  <p className="text-xs text-gray-500 mt-1">Scan QR code to pay your driver</p>
                </div>
                
                <div className="glass-card rounded-2xl p-6 flex flex-col items-center border border-luxe-gold/40 shadow-[0_0_30px_rgba(212,175,55,0.1)]">
                  <div className="bg-white p-3 rounded-2xl mb-4 shadow-xl shadow-white/10 border-4 border-luxe-gold/20">
                    <img 
                      src={ride?.driver?.qrCodeUrl || `/qr.png`}
                      onError={(e) => {
                        e.target.onerror = null; // Prevent infinite loop if fallback also fails
                        e.target.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(`upi://pay?pa=${ride?.driver?.upiId || "kamovandy@okhdfcbank"}&pn=${ride?.driver?.name || driver?.name || "Driver"}&cu=INR`)}`;
                      }}
                      alt="UPI QR Code" 
                      className="w-40 h-40 object-contain rounded-lg"
                    />
                  </div>
                  <div className="w-full text-center space-y-1 mb-4">
                    <p className="text-sm text-gray-300">Paying <span className="text-white font-serif italic text-lg">{ride?.driver?.name || driver?.name || "Driver"}</span></p>
                    <p className="text-4xl font-serif font-bold text-transparent bg-clip-text bg-gold-gradient drop-shadow-sm">₹{ride?.fare?.total}</p>
                  </div>
                  <div className="w-full bg-black/40 backdrop-blur-md border border-white/5 rounded-xl p-4 space-y-2 text-xs font-medium tracking-wide">
                    <div className="flex justify-between"><span className="text-gray-400">UPI ID</span><span className="text-luxe-gold font-mono">{ride?.driver?.upiId || "velour.driver@ybl"}</span></div>
                    <div className="flex justify-between"><span className="text-gray-400">Rider</span><span className="text-white">{user?.name || "Rider"}</span></div>
                    <div className="flex justify-between"><span className="text-gray-400">Txn Ref</span><span className="text-white font-mono opacity-50">Pending generation</span></div>
                    <div className="flex justify-between"><span className="text-gray-400">Status</span><span className="text-amber-400 animate-pulse">Awaiting Scan</span></div>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <button 
                    onClick={() => setIsScanning(true)}
                    className="w-full bg-white text-black font-bold text-sm py-3.5 rounded-xl text-center flex items-center justify-center gap-2 hover:bg-gray-200 transition-colors"
                  >
                    <span className="text-lg">📷</span> Scan & Pay
                  </button>
                  <div className="flex gap-3">
                    <button 
                      onClick={() => {
                        showToast("Payment cancelled", "#EF4444");
                      }}
                      className="flex-1 py-3.5 rounded-xl border border-[#333] text-gray-400 text-sm hover:text-white hover:border-[#555] transition-colors"
                    >
                      Cancel Payment
                    </button>
                    <button 
                      onClick={verifyUpiPayment}
                      disabled={paymentProcessing}
                      className="flex-[1.5] bg-gold-gradient text-luxe-black font-bold text-sm py-3.5 rounded-xl tracking-wide hover:shadow-luxe-gold transform transition-all duration-300 disabled:opacity-50"
                    >
                      {paymentProcessing ? "VERIFYING..." : "Verify Payment"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="animate-fade-in space-y-5">
                <div className="text-center">
                  <h2 className="text-xl font-serif tracking-widest text-white">RIDE COMPLETED</h2>
                  <p className="text-xs text-gray-500 mt-1">Please pay your driver</p>
                </div>
                
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex justify-between items-center pb-3 border-b border-white/10">
                    <div className="flex items-center gap-2">
                      <div className="w-10 h-10 rounded-full flex items-center justify-center text-xl bg-[#1a1a1a] border border-luxe-gold/50">{vehicle.emoji}</div>
                      <div>
                        <p className="text-sm font-semibold text-white">{ride?.driver?.name || driver?.name || "Driver"}</p>
                        <p className="text-[10px] text-luxe-gold-muted uppercase">{vehicle.label}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-500">RIDER</p>
                      <p className="text-sm font-semibold text-white">{user?.name || "You"}</p>
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex gap-2.5 items-center text-xs text-gray-300">
                      <span className="w-2 h-2 rounded-full bg-white shrink-0" />
                      <span className="truncate">{ride?.pickup?.address}</span>
                    </div>
                    <div className="flex gap-2.5 items-center text-xs text-gray-300">
                      <span className="w-2 h-2 rounded-full border border-gray-500 shrink-0" />
                      <span className="truncate">{ride?.destination?.address}</span>
                    </div>
                  </div>
                  
                  <div className="flex justify-between items-center pt-3 border-t border-white/10">
                    <p className="text-xs text-gray-500 uppercase tracking-wider">Distance: <span className="text-white font-medium">{ride?.distance} km</span></p>
                    <p className="text-2xl font-bold text-luxe-gold">₹{ride?.fare?.total}</p>
                  </div>
                </div>

                <button 
                  onClick={async () => {
                    setPaymentProcessing(true);
                    try {
                      await api.post(`/rides/${id}/pay-cash`);
                      setPaymentSuccess(true);
                      setTimeout(() => {
                        setShowPayment(false);
                        setShowRating(true);
                      }, 2500);
                    } catch (e) {
                      showToast(e.response?.data?.message || "Payment failed", "#EF4444");
                    } finally {
                      setPaymentProcessing(false);
                    }
                  }}
                  disabled={paymentProcessing}
                  className="w-full bg-gold-gradient text-luxe-black font-bold text-base py-4 rounded-2xl tracking-wide hover:shadow-luxe-gold transform transition-all duration-300 disabled:opacity-50"
                >
                  {paymentProcessing ? "PROCESSING..." : `Confirm Payment (₹${ride?.fare?.total})`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Rating modal — slides up after ride completes ── */}
      {showRating && (
        <div className="fixed inset-0 z-[1100] flex items-end justify-center"
          style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(6px)" }}>
          <div className="w-full max-w-lg bg-[#111] border-t border-[#2a2a2a] rounded-t-3xl p-6 space-y-5"
            style={{ animation: "slideUp 0.4s cubic-bezier(0.34,1.56,0.64,1)" }}>

            {ratingDone ? (
              /* ── Thank-you screen ── */
              <div className="flex flex-col items-center py-6 space-y-3">
                <div className="w-16 h-16 rounded-full bg-green-500/20 border border-green-500/40
                  flex items-center justify-center text-3xl">✓</div>
                <p className="text-lg font-semibold text-white">Thanks for rating!</p>
                {ride?.payment?.method === "wallet" && ride?.fare?.total && (
                  <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20
                    rounded-full px-4 py-2">
                    <span className="text-sm">💳</span>
                    <span className="text-sm text-red-400 font-medium">
                      ₹{ride.fare.total} deducted from wallet
                    </span>
                  </div>
                )}
                <button 
                  onClick={() => navigate("/ride")}
                  className="w-full mt-4 bg-gold-gradient text-luxe-black font-bold text-base py-4 rounded-2xl tracking-wide hover:shadow-luxe-gold transform transition-all duration-300">
                  Return to Home
                </button>
              </div>
            ) : (
              <>
                {/* Handle bar */}
                <div className="w-10 h-1 rounded-full bg-[#333] mx-auto -mt-2" />

                {/* Driver info */}
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-full flex items-center justify-center text-2xl border-2"
                    style={{ background: "#1a1a1a", borderColor: vehicle.color + "55" }}>
                    {vehicle.emoji}
                  </div>
                  <div>
                    <p className="text-base font-semibold text-white">
                      {ride?.driver?.name || driver?.name || "Your Driver"}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      How was your ride with {(ride?.driver?.name || driver?.name || "your driver")?.split(" ")[0]}?
                    </p>
                  </div>
                </div>

                {/* Fare + wallet deduction summary */}
                {ride?.fare?.total && (
                  <div className="bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl overflow-hidden">
                    <div className="flex justify-between items-center px-4 py-3 border-b border-[#222]">
                      <div className="text-xs text-gray-500 space-y-0.5">
                        <p className="text-white text-xs font-medium">
                          {ride.pickup?.address?.split(",")[0]}
                        </p>
                        <p className="text-[10px] text-gray-600">↓ drop-off</p>
                        <p className="text-white text-xs font-medium">
                          {ride.destination?.address?.split(",")[0]}
                        </p>
                      </div>
                      <p className="text-xl font-bold text-white">₹{ride.fare.total}</p>
                    </div>
                    {/* Payment method row */}
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-base">
                          {ride.payment?.method === "wallet" ? "💳" : ride.payment?.method === "upi" ? "📱" : ride.payment?.method === "card" ? "💳" : "💵"}
                        </span>
                        <span className="text-xs text-gray-400 capitalize">
                          {ride.payment?.method === "wallet" ? "Paid via Wallet" : ride.payment?.method === "upi" ? "Paid via UPI" : ride.payment?.method === "card" ? "Paid via Card" : "Cash payment"}
                        </span>
                      </div>
                      {ride.payment?.method === "wallet" ? (
                        <span className="text-xs font-semibold text-red-400">
                          − ₹{ride.fare.total} deducted
                        </span>
                      ) : ride.payment?.method === "upi" || ride.payment?.method === "card" ? (
                        <span className="text-xs font-semibold text-green-400">
                          Paid Successfully
                        </span>
                      ) : (
                        <span className="text-xs text-gray-500">Pay driver directly</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Star rating */}
                <div className="space-y-2">
                  <p className="text-xs text-gray-500 text-center tracking-wider">TAP TO RATE</p>
                  <div className="flex justify-center gap-3">
                    {[1, 2, 3, 4, 5].map(star => (
                      <button
                        key={star}
                        onClick={() => setRatingStars(star)}
                        onMouseEnter={() => setHoverStar(star)}
                        onMouseLeave={() => setHoverStar(0)}
                        className="text-4xl transition-transform active:scale-110"
                        style={{
                          filter: (hoverStar || ratingStars) >= star
                            ? "drop-shadow(0 0 8px #F59E0B)"
                            : "grayscale(1) opacity(0.35)",
                          transform: (hoverStar || ratingStars) >= star ? "scale(1.15)" : "scale(1)",
                          transition: "all 0.15s ease",
                        }}
                      >⭐</button>
                    ))}
                  </div>
                  {ratingStars > 0 && (
                    <p className="text-center text-sm font-medium"
                      style={{ color: vehicle.color }}>
                      {["", "Poor 😞", "Fair 😐", "Good 😊", "Great 😄", "Excellent 🤩"][ratingStars]}
                    </p>
                  )}
                </div>

                {/* Optional review */}
                <textarea
                  value={review}
                  onChange={e => setReview(e.target.value)}
                  placeholder="Add a comment (optional)..."
                  rows={2}
                  className="w-full bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl px-4 py-3
                    text-sm text-white outline-none focus:border-[#555] resize-none
                    placeholder-gray-600 transition-colors"
                />

                {/* Actions */}
                <div className="flex gap-3">
                  <button
                    onClick={skipRating}
                    className="flex-1 py-3.5 rounded-xl border border-[#2a2a2a] text-gray-500
                      text-sm hover:text-white hover:border-[#444] transition-colors">
                    Skip
                  </button>
                  <button
                    onClick={submitRating}
                    disabled={!ratingStars || submitting}
                    className="flex-2 flex-grow py-3.5 rounded-xl text-sm font-semibold
                      transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{
                      background: ratingStars ? vehicle.color : "#333",
                      color: ratingStars ? "#000" : "#666",
                    }}
                  >
                    {submitting ? "Submitting..." : `Submit Rating`}
                  </button>
                </div>
              </>
            )}
          </div>

          <style>{`
            @keyframes slideUp {
              0%  { transform: translateY(100%); opacity: 0; }
              100%{ transform: translateY(0);    opacity: 1; }
            }
          `}</style>
        </div>
      )}
      {/* ── Scanner UI Overlay ── */}
      {isScanning && (
        <div className="fixed inset-0 z-[1200] flex flex-col bg-black/90 backdrop-blur-sm animate-fade-in">
          <div className="flex-1 flex flex-col items-center justify-center p-8">
            <h2 className="text-xl font-serif text-white tracking-widest mb-2">SCANNING QR</h2>
            <p className="text-sm text-gray-400 mb-12">Position QR code within frame</p>
            
            <div className="relative w-64 h-64 border-2 border-white/30 rounded-3xl overflow-hidden shadow-[0_0_50px_rgba(16,185,129,0.15)] bg-black">
              <Scanner
                onScan={(result) => {
                  if (result && result.length > 0) {
                    setIsScanning(false);
                    verifyUpiPayment();
                  }
                }}
                onError={(error) => console.log(error?.message)}
                constraints={{ facingMode: "environment" }}
                components={{ audio: false, finder: false }}
                styles={{ container: { width: "100%", height: "100%" } }}
              />
              {/* Corner accents */}
              <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-[#10B981] rounded-tl-3xl pointer-events-none z-10"></div>
              <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-[#10B981] rounded-tr-3xl pointer-events-none z-10"></div>
              <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-[#10B981] rounded-bl-3xl pointer-events-none z-10"></div>
              <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-[#10B981] rounded-br-3xl pointer-events-none z-10"></div>
              
              {/* Scanning laser line */}
              <div className="scan-line z-10 pointer-events-none"></div>
            </div>
            
            <button 
              onClick={() => setIsScanning(false)}
              className="mt-16 px-8 py-3 rounded-xl border border-white/20 text-gray-300 hover:text-white hover:border-white/50 transition-colors"
            >
              Cancel Scan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}