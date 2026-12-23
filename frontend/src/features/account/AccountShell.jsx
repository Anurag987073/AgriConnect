const Shell = ({ title, children }) => (
  <div className="page-container py-12">
    <h1 className="text-3xl font-bold">{title}</h1>
    <div className="mt-6">{children}</div>
  </div>
);

export default Shell;
