CREATE view vwFoodCost4 as
SELECT     cdate, Name, SUM(Beverage) AS Bev, SUM(food) AS Food, 0 AS BevIss, 0 AS FoodIss, 0 AS Banquet
FROM         vwFoodCost1
GROUP BY cdate, Name
UNION ALL

SELECT     cdate, 'Mini Bar' as Name, sum(mini) AS Bev, 0 AS Food, 0 AS BevIss, 0 AS FoodIss, 0 AS Banquet
FROM         roomclos
GROUP BY cdate
UNION ALL

SELECT     FDate AS cdate, 'Banquet' AS Name, 0 AS Bev, 0 AS Food, 0 AS BevIss, 0 AS FoodIss, SUM(Grand) AS Banquet
FROM         dbo.EventBill
GROUP BY fdate
UNION ALL
SELECT     tdate AS Cdate, depart AS Name, 0 AS Bev, 0 AS Food, beviss AS BevIss, 0 AS FoodIss, 0 AS Banquet
FROM         generalstore.dbo.vwFoodCost2
UNION ALL
SELECT     tdate AS Cdate, depart AS Name, 0 AS Bev, 0 AS Food, 0 AS BevIss, foodiss AS FoodIss, 0 AS Banquet
FROM         generalstore.dbo.vwFoodCost3
