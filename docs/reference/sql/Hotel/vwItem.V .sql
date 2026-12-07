CREATE VIEW dbo.vwItem
AS
SELECT     GeneralStore.dbo.Item.itemcode, GeneralStore.dbo.Item.itemname, GeneralStore.dbo.Item.ConsType, GeneralStore.dbo.Item.Packing, 
                      GeneralStore.dbo.Item.pprice, GeneralStore.dbo.Item.unittype, GeneralStore.dbo.Category.CatName
FROM         GeneralStore.dbo.Item INNER JOIN
                      GeneralStore.dbo.Category ON GeneralStore.dbo.Item.CatId = GeneralStore.dbo.Category.CatId

