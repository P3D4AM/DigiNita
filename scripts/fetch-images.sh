#!/bin/bash
# Fetch product images via z-ai image-search, using stdout redirection
cd /home/z/my-project/scripts/images

fetch() {
  local name="$1"; local query="$2"; local count="$3"
  z-ai image-search -q "$query" --count $count --gl us --no-rank > "$name.raw" 2>/dev/null
  # Strip status lines before JSON
  sed -n '/^{/,$p' "$name.raw" > "$name.json"
  rm -f "$name.raw"
  echo "done: $name ($(grep -c original_url $name.json) urls)"
}

# batch 1
fetch smartphone "modern smartphone product photo on white background" 8 &
fetch laptop "laptop computer product photo on white background" 6 &
fetch headphones "wireless headphones earbuds product photo white background" 6 &
fetch tv "smart television on white background product" 4 &
wait
# batch 2
fetch watch "luxury analog wristwatch product photo white background" 5 &
fetch sneakers "running sneakers sport shoes product photo white background" 5 &
fetch cosmetics "cosmetics skincare perfume bottle product white background" 6 &
fetch appliance "vacuum cleaner modern home appliance product photo" 4 &
wait
# batch 3
fetch tablet "tablet computer product photo white background" 4 &
fetch gaming "game console controller product photo white background" 4 &
fetch camera "digital mirrorless camera product photo white background" 4 &
fetch kitchen "coffee maker espresso machine product photo" 4 &
wait
# batch 4
fetch smartwatch "smart watch fitness tracker product photo white background" 4 &
fetch furniture "modern office chair product photo" 4 &
fetch bag "laptop backpack bag product photo white background" 4 &
fetch powerbank "power bank portable charger product photo white background" 3 &
wait
# batch 5
fetch airfryer "air fryer kitchen appliance product photo" 3 &
fetch hairdryer "professional hair dryer product photo white background" 3 &
fetch blender "blender juicer kitchen appliance product photo" 3 &
fetch mouse "wireless computer mouse product photo white background" 3 &
wait
echo "ALL DONE"
