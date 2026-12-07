create view vwministock2 as 
select room,depart,code,sum(opening) as opening,sum(rec) as rec,sum(issue) as issue,sum(returnqty) as returnqty
from vwministock1
group by room,depart,code

