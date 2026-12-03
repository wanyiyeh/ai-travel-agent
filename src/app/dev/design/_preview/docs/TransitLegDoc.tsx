"use client";

import { TransitLeg } from "@/components/itinerary/TransitLeg";

import { DocSection, Usage } from "../chrome/DocKit";
import { CURRENCY } from "../itineraryFixtures";

export default function TransitLegDoc() {
  return (
    <>
      <DocSection id="variants" title="有無票價" hint="Fare">
        <div className="grid max-w-2xl gap-4">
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
          use={[<>只用在移動日的跨城市交通；它不是地點，沒有編號、照片與操作。</>]}
          avoid={[<>景點之間的步行、搭車：那是 TravelConnector。</>]}
        />
      </DocSection>
    </>
  );
}
