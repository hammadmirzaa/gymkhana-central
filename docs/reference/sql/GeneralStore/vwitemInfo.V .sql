CREATE view vwitemInfo as select saldetail.itemcode,unit,Rate, (select itemname from item where item.itemcode=saldetail.itemcode) as name From saldetail, Item Where saldetail.itemcode = Item.itemcode
