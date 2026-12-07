create view vwTrail as
SELECT vwtrailopen.Code, vwtrailopen.Name, vwtrailopen.B as dr,0 as cr
FROM vwtrailopen
where b > 0

UNION SELECT vwtrailopen.Code, vwtrailopen.Name,0 as dr, vwtrailopen.B as cr
FROM vwtrailopen
where b < 0



