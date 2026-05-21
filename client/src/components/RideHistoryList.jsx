export default function RideHistoryList({ rides = [] }) {
  return (
    <div className="bg-[#111] border border-[#222] rounded-2xl p-4">
      <p className="text-xs text-gray-400 tracking-widest mb-2">RIDE HISTORY</p>
      {rides.length === 0 ? (
        <p className="text-xs text-gray-600">No past rides</p>
      ) : (
        rides.slice(0, 6).map((ride) => (
          <div key={ride._id} className="py-3 border-b border-[#1a1a1a] last:border-0">
            <div className="flex justify-between items-start mb-1">
              <div>
                <p className="text-sm font-medium text-white">{ride.rider?.name || ride.riderName || "Rider"}</p>
                <p className="text-[10px] text-gray-500 uppercase flex items-center gap-1.5 mt-0.5">
                  <span className={`inline-block w-1.5 h-1.5 rounded-full ${
                    ride.status === "completed" ? "bg-green-400" :
                    ride.status === "cancelled" ? "bg-red-400" : "bg-blue-400"
                  }`}></span>
                  {ride.status}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-white">₹{ride.fare?.total || 0}</p>
                <p className="text-[10px] text-gray-500 capitalize">
                  {ride.payment?.method === "wallet" ? "💳 Wallet" : ride.payment?.method === "cash" ? "💵 Cash" : ride.payment?.method === "upi" ? "📱 UPI" : "Payment"}
                </p>
              </div>
            </div>
            
            <div className="mt-2 space-y-1">
              <p className="text-[11px] text-gray-400 truncate">
                <span className="text-white">↑</span> {ride.pickup?.address || ride.pickupLocation}
              </p>
              <p className="text-[11px] text-gray-400 truncate">
                <span className="text-white">↓</span> {ride.destination?.address || ride.destinationLocation}
              </p>
            </div>
            
            <div className="flex justify-between items-end mt-2 text-[10px]">
              <div className="text-gray-500 flex gap-3">
                <span>📏 {ride.distance ? `${ride.distance} km` : "N/A"}</span>
                {ride.rating?.driverRating && (
                  <span className="text-amber-400">★ {ride.rating.driverRating} Received</span>
                )}
              </div>
              <div className="text-gray-600 text-right">
                {new Date(ride.createdAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short"
                })}
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
