import { routeHref } from "../router"
import { Archived } from "../screens/Archived"
import { Dictations } from "../screens/Dictations"
import { PackContents } from "../screens/PackContents"
import { PackForm } from "../screens/PackForm"
import { PacksList } from "../screens/PacksList"
import { TopicForm } from "../screens/TopicForm"
import { TopicsList } from "../screens/TopicsList"
import type { ScreenProps } from "../screens/types"
import { WordForm } from "../screens/WordForm"
import { Words } from "../screens/Words"
import { BadgeForm } from "../screens/BadgeForm"
import { Badges } from "../screens/Badges"
import { Buddies } from "../screens/Buddies"
import { BuddyForm } from "../screens/BuddyForm"
import { ShopItemForm } from "../screens/ShopItemForm"
import { ShopItems } from "../screens/ShopItems"

/**
 * Chooses the screen for the current hash route. The key is the route href,
 * so moving from one editor to another remounts the form with fresh values
 * instead of carrying the previous record's state.
 */
export function ScreenContent(props: ScreenProps) {
  return <div key={routeHref(props.route)}>{screenFor(props)}</div>
}

function screenFor(props: ScreenProps) {
  switch (props.route.screen) {
    case "topics":
      return <TopicsList {...props} />
    case "topicNew":
    case "topic":
      return <TopicForm {...props} />
    case "packs":
      return <PacksList {...props} />
    case "packNew":
    case "pack":
      return <PackForm {...props} />
    case "packContents":
      return <PackContents {...props} />
    case "words":
      return <Words {...props} />
    case "wordNew":
    case "word":
      return <WordForm {...props} />
    case "archived":
      return <Archived {...props} />
    case "dictations":
    case "dictationChild":
    case "dictationRecord":
      return <Dictations {...props} />
    case "buddies":
      return <Buddies {...props} />
    case "badges":
      return <Badges {...props} />
    case "badge":
      return <BadgeForm {...props} />
    case "buddyNew":
    case "buddy":
      return <BuddyForm {...props} />
    case "shop":
      return <ShopItems {...props} />
    case "shopNew":
    case "shopItem":
      return <ShopItemForm {...props} />
  }
}
