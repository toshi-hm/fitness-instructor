import { useEffect, useState } from "react";

/** 画面に入ったら true。グラフの動きを、見えたときに始める */
export const useSeen = <T extends Element>(): [(element: T | null) => void, boolean] => {
  // あとから現れた要素も見張れるよう、ref ではなく state で受け取る
  const [element, setElement] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { threshold: 0.3 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, seen];
};
