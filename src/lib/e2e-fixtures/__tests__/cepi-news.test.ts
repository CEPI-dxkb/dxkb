import { parseCepiNews } from "@/lib/cepi-news";
import { e2eCepiNewsHtml, e2eCepiNewsItems } from "../cepi-news";

describe("e2eCepiNewsHtml", () => {
  it("parses back into every fixture item, newest first, without images", () => {
    const items = parseCepiNews(e2eCepiNewsHtml(), 100);
    expect(items.map((item) => item.title)).toEqual(
      e2eCepiNewsItems.map((item) => item.title),
    );
    expect(items[0]).toEqual({
      title: e2eCepiNewsItems[0].title,
      description: e2eCepiNewsItems[0].summary,
      image: "",
      url: `https://cepi.net/${e2eCepiNewsItems[0].slug}`,
      date: e2eCepiNewsItems[0].date,
    });
  });
});
