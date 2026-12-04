"use client";

import { TransitLeg } from "@/components/itinerary/TransitLeg";

import { Code, DocSection, Usage } from "../chrome/DocKit";
import { CURRENCY, DetailsLink, ItemActions, TRIP_CURRENCY, TRIP_TRANSIT } from "../itineraryFixtures";

export default function TransitLegDoc() {
  return (
    <>
      <DocSection id="variants" title="有無票價" hint="Fare">
        <div className="grid max-w-2xl gap-4">
          <TransitLeg {...TRIP_TRANSIT} currency={TRIP_CURRENCY} details={<DetailsLink />} actions={<ItemActions />} handleProps={{}} />
          <TransitLeg
            name="新幹線 東京 → 京都"
            description="希望號約每 10 分鐘一班，坐右側可看富士山。"
            durationMinutes={135}
            cost={14170}
            currency={CURRENCY}
          />
          <TransitLeg name="國際線 京都 → 首爾" description="從關西機場出發。" durationMinutes={110} />
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>只用在移動日的跨城市交通；它不是地點，沒有編號與照片。</>,
            <>有出發與抵達地時傳 <Code>from</Code>、<Code>to</Code>，畫成「From → To」；沒有就顯示 <Code>name</Code>。</>,
            <>位置固定：景點可以拖到它的前面或後面，它本身不跟著換天。</>,
          ]}
          avoid={[<>景點之間的步行、搭車：那是 TravelConnector。</>]}
        />
      </DocSection>
    </>
  );
}
