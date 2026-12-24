import { useEffect, useState } from "react";
import * as returnService from "../../../services/returnService.js";
import { ReturnCard } from "./ReturnCard.jsx";

/** The returns of one order, on its page. Shows nothing when there are none. */
export const OrderReturns = ({ orderId }) => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    returnService.getReturns({ orderId, pageSize: 100 }).then((r) => setData(r.data.data)).catch(() => setFailed(true));
  }, [orderId]);
  if (failed) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">This order's returns couldn't be loaded.</p>;
  if (!data?.returns.length) return null;
  return (
    <section aria-label="Returns" className="space-y-3">
      {data.returns.map((request) => (
        <ReturnCard key={request.id} request={request} refundMethods={data.refundMethods} showOrder={false}
          onChange={(next) => setData((old) => ({ ...old, returns: old.returns.map((r) => (r.id === next.id ? next : r)) }))} />
      ))}
    </section>
  );
};
