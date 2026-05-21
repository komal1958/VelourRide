export default function DriverEarningsPanel({ earnings, ratings }) {
  return (
    <div className="bg-luxe-dark border border-luxe-gold/30 rounded-3xl p-6 shadow-luxe-gold relative overflow-hidden">
      <div className="absolute -top-10 -right-10 w-40 h-40 bg-luxe-gold/5 blur-[50px] rounded-full pointer-events-none"></div>
      <p className="text-[10px] text-luxe-silver/60 tracking-[0.2em] font-semibold mb-2">EARNINGS DASHBOARD</p>
      <p className="text-4xl font-serif font-bold text-transparent bg-clip-text bg-gold-gradient relative z-10">₹{earnings?.total || 0}</p>
      <div className="grid grid-cols-3 gap-3 mt-6 text-center relative z-10">
        <div className="bg-luxe-gray/50 rounded-2xl p-3 border border-white/5 shadow-sm">
          <p className="text-[10px] text-luxe-silver/60 uppercase tracking-wide">Today</p>
          <p className="text-sm font-serif font-bold text-white mt-1">₹{earnings?.today || 0}</p>
        </div>
        <div className="bg-luxe-gray/50 rounded-2xl p-3 border border-white/5 shadow-sm">
          <p className="text-[10px] text-luxe-silver/60 uppercase tracking-wide">Completed</p>
          <p className="text-sm font-serif font-bold text-white mt-1">{earnings?.ridesCount || 0}</p>
        </div>
        <div className="bg-luxe-gray/50 rounded-2xl p-3 border border-white/5 shadow-sm">
          <p className="text-[10px] text-luxe-silver/60 uppercase tracking-wide">Ratings</p>
          <p className="text-sm font-serif font-bold text-luxe-gold mt-1 flex items-center justify-center gap-1">
            <span className="text-[10px]">★</span>
            {ratings?.average ?? "-"} <span className="text-[9px] text-luxe-silver/50 ml-0.5">({ratings?.count || 0})</span>
          </p>
        </div>
      </div>
    </div>
  );
}
