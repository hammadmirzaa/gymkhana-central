create view vwminiStock4 as 
SELECT     Room, Depart, Code, SUM(Opening) AS opening, SUM(Rec) AS rec, SUM(issue) AS issue, SUM(REturnqty) AS returnqty
FROM         dbo.vwMiniStock3
GROUP BY Room, Depart, Code

